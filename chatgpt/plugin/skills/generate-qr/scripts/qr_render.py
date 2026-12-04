"""Text, SVG and one-bit indexed PNG rendering."""

from dataclasses import dataclass
import re
import struct
import zlib

MAX_SAFE_INTEGER = 2 ** 53 - 1


def render_text(matrix, *, zero='  ', one='@@', include_quiet_zone=True):
    if not isinstance(zero, str) or not isinstance(one, str) or re.search(r'[\r\n]', zero + one):
        raise ValueError('Text module representations must be strings without line breaks')
    margin = matrix.quiet_zone if include_quiet_zone else 0
    side = zero * margin
    blank = zero * (matrix.width + 2 * margin)
    rows = [blank] * margin
    for y in range(matrix.height):
        start = y * matrix.width
        row = ''.join(one if value == 1 else zero for value in matrix.modules[start:start + matrix.width])
        rows.append(side + row + side)
    return '\n'.join(rows + [blank] * margin)


def parse_color(color):
    if not isinstance(color, str):
        raise ValueError('Image colors must be strings')
    if color.lower() == 'transparent':
        return (0, 0, 0, 0)
    if not re.fullmatch(r'#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})', color, re.ASCII | re.IGNORECASE):
        raise ValueError('Expected #RGB, #RGBA, #RRGGBB, #RRGGBBAA, or transparent for an image color')
    digits = color[1:]
    if len(digits) <= 4:
        digits = ''.join(character * 2 for character in digits)
    if len(digits) == 6:
        digits += 'ff'
    return tuple(bytes.fromhex(digits))


class ImageLayout:
    def __init__(self, matrix, *, zero_color=None, one_color='#000', transparent=False,
                 invert=False, include_quiet_zone=True):
        self.matrix = matrix
        self.margin = matrix.quiet_zone if include_quiet_zone else 0
        self.width = matrix.width + 2 * self.margin
        self.height = matrix.height + 2 * self.margin
        self.background = int(bool(invert))
        zero = parse_color(zero_color if zero_color is not None else 'transparent' if transparent else '#fff')
        if transparent and zero[3] != 0:
            raise ValueError('Transparency requires a fully transparent zero color')
        self.palette = (zero, parse_color(one_color))

    def runs(self, y, value):
        row = y - self.margin
        if not 0 <= row < self.matrix.height:
            if value == self.background:
                yield 0, self.width
            return

        offset = row * self.matrix.width
        start = None
        for x in range(self.width):
            column = x - self.margin
            module = self.background
            if 0 <= column < self.matrix.width:
                module ^= self.matrix.modules[offset + column] == 1
            if module == value:
                if start is None:
                    start = x
            elif start is not None:
                yield start, x
                start = None
        if start is not None:
            yield start, self.width


def round_positive(value):
    integer = int(value)
    return integer + (value - integer >= 0.5)


def image_size(layout, width, height):
    for dimension in (width, height):
        if dimension is not None and (type(dimension) is not int or not 1 <= dimension <= MAX_SAFE_INTEGER):
            raise ValueError('Image width and height must be positive integers')
    if width is None and height is None:
        return None
    if width is None:
        width = max(1, round_positive(height * layout.width / layout.height))
    if height is None:
        height = max(1, round_positive(width * layout.height / layout.width))
    if max(width, height) > MAX_SAFE_INTEGER:
        raise ValueError('Calculated image dimensions exceed the safe integer range')
    return width, height


def png_chunk(kind, data):
    payload = kind + data
    return struct.pack('>I', len(data)) + payload + struct.pack('>I', zlib.crc32(payload))


def stored_deflate(data):
    parts = [b'\x78\x01']
    for offset in range(0, len(data), 65535):
        block = data[offset:offset + 65535]
        length = len(block)
        parts.extend((struct.pack('<BHH', offset + length == len(data), length, length ^ 0xffff), block))
    parts.append(struct.pack('>I', zlib.adler32(data)))
    return b''.join(parts)


def render_png(matrix, *, width=None, height=None, scale=None, compression_level=0, **options):
    if scale is not None and (type(scale) is not int or not 1 <= scale <= MAX_SAFE_INTEGER):
        raise ValueError('PNG scale must be a positive integer')
    if type(compression_level) is not int or not 0 <= compression_level <= 9:
        raise ValueError('PNG compression level must be an integer from 0 to 9')
    layout = ImageLayout(matrix, **options)
    size = image_size(layout, width, height)
    if size and scale is not None:
        raise ValueError('PNG scale cannot be combined with width or height')
    if size:
        width, height = size
    else:
        scale = 8 if scale is None else scale
        width, height = layout.width * scale, layout.height * scale
    if not (1 <= width <= 4096 and 1 <= height <= 4096):
        raise ValueError('PNG dimensions must be between 1 and 4096 pixels per side')
    fit = min(width / layout.width, height / layout.height)
    if fit < 1:
        raise ValueError('PNG requires at least one pixel per module')
    left = (width - round_positive(layout.width * fit)) // 2
    top = (height - round_positive(layout.height * fit)) // 2
    stride = 1 + (width + 7) // 8
    scanlines = bytearray(stride * height)
    for y in range(layout.height):
        first_row = top + round_positive(y * fit)
        end_row = top + round_positive((y + 1) * fit)
        row = bytearray(stride)
        for start, end in layout.runs(y, 1):
            for x in range(left + round_positive(start * fit), left + round_positive(end * fit)):
                row[1 + x // 8] |= 0x80 >> (x % 8)
        scanlines[first_row * stride:end_row * stride] = row * (end_row - first_row)

    zero, one = layout.palette
    parts = [
        b'\x89PNG\r\n\x1a\n',
        png_chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 1, 3, 0, 0, 0)),
        png_chunk(b'PLTE', bytes(zero[:3] + one[:3])),
    ]
    alpha = bytes((zero[3], one[3])).rstrip(b'\xff')
    if alpha:
        parts.append(png_chunk(b'tRNS', alpha))
    compressed = zlib.compress(scanlines, compression_level) if compression_level else b''
    stored_size = 6 + len(scanlines) + 5 * ((len(scanlines) + 65534) // 65535)
    if not compressed or len(compressed) >= stored_size:
        compressed = stored_deflate(scanlines)
    parts.extend((png_chunk(b'IDAT', compressed), png_chunk(b'IEND', b'')))
    return b''.join(parts)


@dataclass
class Rectangle:
    x: int
    y: int
    width: int
    height: int = 1


def paint(color):
    red, green, blue, alpha = color
    rgb = bytes((red, green, blue)).hex()
    hex_color = rgb[::2] if rgb[::2] == rgb[1::2] else rgb
    fill = '' if rgb == '000000' else f' fill="#{hex_color}"'
    opacity = '' if alpha == 255 else f' fill-opacity="{alpha / 255:.4f}"'.replace('0.', '.', 1)
    if opacity:
        opacity = opacity[:-1].rstrip('0') + '"'
    return fill + opacity


def path_data(rectangles):
    previous_x = previous_y = 0
    commands = []
    for rect in rectangles:
        x, y, width, height = rect.x, rect.y, rect.width, rect.height
        absolute = f'M{x} {y}'
        dx, dy = x - previous_x, y - previous_y
        separator = ' ' if dy >= 0 else ''
        relative = f'm{dx}{separator}{dy}'
        move = relative if commands and len(relative) < len(absolute) else absolute
        return_x = f'H{x}' if len(str(x)) < len(str(-width)) else f'h{-width}'
        commands.append(f'{move}h{width}v{height}{return_x}z')
        previous_x, previous_y = x, y
    return ''.join(commands)


def region(layout, value):
    color = layout.palette[value]
    if color[3] == 0:
        return ''
    rows, rectangles = [], []
    previous = {}
    for y in range(layout.height):
        current = {}
        for x, end in layout.runs(y, value):
            width = end - x
            rows.append(Rectangle(x, y, width))
            existing = previous.get(x)
            if existing is not None and existing.width == width:
                existing.height += 1
            else:
                existing = Rectangle(x, y, width)
                rectangles.append(existing)
            current[x] = existing
        previous = current
    if not rows:
        return ''
    shortest = min(path_data(rectangles), path_data(rows), key=len)
    return f'<path{paint(color)} d="{shortest}"/>'


def svg_number(value):
    formatted = f'{value:.10f}'.rstrip('0').rstrip('.')
    return '0' if formatted == '-0' else formatted


def render_svg(matrix, *, width=None, height=None, **options):
    layout = ImageLayout(matrix, **options)
    zero, one = region(layout, 0), region(layout, 1)
    content = zero + one
    modules_w, modules_h = layout.width, layout.height
    for value, foreground in ((0, one), (1, zero)):
        color = layout.palette[value]
        if color[3] and layout.palette[1 - value][3] == 255:
            candidate = f'<path{paint(color)} d="M0 0h{modules_w}v{modules_h}H0z"/>' + foreground
            if len(candidate) < len(content):
                content = candidate
    size = image_size(layout, width, height)
    dimensions = ''
    view_box = f'0 0 {modules_w} {modules_h}'
    if size:
        width, height = size
        dimensions = f' width="{width}" height="{height}"'
        fit = min(width / modules_w, height / modules_h)
        view_w = max(modules_w, width / fit)
        view_h = max(modules_h, height / fit)
        left, top = (modules_w - view_w) / 2, (modules_h - view_h) / 2
        view_box = ' '.join(map(svg_number, (left, top, view_w, view_h)))
        if layout.palette[0][3] and (left < -1e-10 or top < -1e-10):
            outer = f'M{svg_number(left)} {svg_number(top)}h{svg_number(view_w)}v{svg_number(view_h)}H{svg_number(left)}z'
            inner = f'M0 0h{modules_w}v{modules_h}H0z'
            content = f'<path{paint(layout.palette[0])} fill-rule="evenodd" d="{outer}{inner}"/>' + content
    return (f'<svg xmlns="http://www.w3.org/2000/svg"{dimensions} viewBox="{view_box}"'
            f' shape-rendering="crispEdges">{content}</svg>')
