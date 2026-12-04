"""Codeword placement and function patterns for QR Model 2 and rMQR."""

from qr_tables import QR_ALIGNMENT


def bit(value, index):
    return (value >> index) & 1


def bch(value, polynomial, degree):
    remainder = value << degree
    for index in range(remainder.bit_length() - 1, degree - 1, -1):
        if bit(remainder, index):
            remainder ^= polynomial << (index - degree)
    return (value << degree) | remainder


class Matrix:
    def __init__(self, width, height):
        self.width = width
        self.height = height
        self.modules = bytearray(width * height)
        self.reserved = bytearray(width * height)

    def fixed(self, x, y, value):
        index = y * self.width + x
        self.reserved[index] = 1
        self.modules[index] = value

    def rings(self, x, y, colors):
        radius = len(colors) - 1
        for row in range(max(0, y - radius), min(self.height, y + radius + 1)):
            for column in range(max(0, x - radius), min(self.width, x + radius + 1)):
                self.fixed(column, row, colors[max(abs(x - column), abs(y - row))])

    def place(self, codewords, rectangular):
        index = 0
        upward = True
        right = self.width - (2 if rectangular else 1)
        while right > 0:
            if not rectangular and right == 6:
                right -= 1
            rows = range(self.height - 1, -1, -1) if upward else range(self.height)
            for y in rows:
                for x in (right, right - 1):
                    position = y * self.width + x
                    if self.reserved[position] or index >= len(codewords) * 8:
                        continue
                    self.modules[position] = bit(codewords[index // 8], 7 - index % 8)
                    index += 1
            upward = not upward
            right -= 2
        if index != len(codewords) * 8:
            raise RuntimeError('Incomplete QR codeword placement')

    def mask(self, predicate):
        for index, reserved in enumerate(self.reserved):
            if not reserved:
                y, x = divmod(index, self.width)
                self.modules[index] ^= predicate(x, y)


MASKS = (
    lambda x, y: (x + y) % 2 == 0,
    lambda x, y: y % 2 == 0,
    lambda x, y: x % 3 == 0,
    lambda x, y: (x + y) % 3 == 0,
    lambda x, y: (y // 2 + x // 3) % 2 == 0,
    lambda x, y: x * y % 2 + x * y % 3 == 0,
    lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0,
    lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0,
)


def qr_format(matrix, level, mask):
    size = matrix.width
    format_level = (1, 0, 3, 2)[level]
    format_bits = bch((format_level << 3) | mask, 0x537, 10) ^ 0x5412
    for index in range(15):
        value = bit(format_bits, index)
        if index < 8:
            matrix.fixed(8, index if index < 6 else index + 1, value)
            matrix.fixed(size - 1 - index, 8, value)
        else:
            matrix.fixed(7 if index == 8 else 14 - index, 8, value)
            matrix.fixed(8, size - 15 + index, value)
    matrix.fixed(8, size - 8, 1)


def line_penalty(line):
    score = 0
    run = 1
    for index in range(1, len(line)):
        if line[index] == line[index - 1]:
            run += 1
            if run >= 5:
                score += 3 if run == 5 else 1
        else:
            run = 1

    # A finder-like sequence needs light modules on both sides.
    padded = bytes(4) + line + bytes(4)
    pattern = b'\x01\x00\x01\x01\x01\x00\x01'
    index = padded.find(pattern)
    while index != -1:
        before = not any(padded[index - 4:index])
        after = not any(padded[index + 7:index + 11])
        if (before and not padded[index + 7]) or (after and not padded[index - 1]):
            score += 40
        index = padded.find(pattern, index + 1)
    return score


def penalty(matrix):
    width, modules = matrix.width, matrix.modules
    score = 0
    for y in range(width):
        start = y * width
        score += line_penalty(modules[start:start + width]) + line_penalty(modules[y::width])
        if y:
            for index in range(start + 1, start + width):
                if modules[index] == modules[index - 1] == modules[index - width] == modules[index - width - 1]:
                    score += 3
    return score + 10 * (abs(20 * sum(modules) - 10 * len(modules)) // len(modules))


def qr_matrix(version, level, codewords):
    size = version * 4 + 17
    matrix = Matrix(size, size)
    for index in range(size):
        matrix.fixed(index, 6, 1 - index % 2)
        matrix.fixed(6, index, 1 - index % 2)
    for x, y in ((3, 3), (size - 4, 3), (3, size - 4)):
        matrix.rings(x, y, (1, 1, 0, 1, 0))
    centers = QR_ALIGNMENT[version - 1]
    if centers:
        last = centers[-1]
        for x in centers:
            for y in centers:
                if (x == 6 and y in (6, last)) or (x == last and y == 6):
                    continue
                matrix.rings(x, y, (1, 0, 1))
    if version >= 7:
        format_bits = bch(version, 0x1f25, 12)
        for index in range(18):
            x, y = size - 11 + index % 3, index // 3
            matrix.fixed(x, y, bit(format_bits, index))
            matrix.fixed(y, x, bit(format_bits, index))

    qr_format(matrix, level, 0)
    matrix.place(codewords, False)
    lowest = float('inf')
    for index, mask in enumerate(MASKS):
        matrix.mask(mask)
        qr_format(matrix, level, index)
        score = penalty(matrix)
        if score < lowest:
            lowest, best = score, bytes(matrix.modules)
        matrix.mask(mask)
    return best


RMQR_ALIGNMENT = {
    27: (), 43: (21,), 59: (19, 39), 77: (25, 51),
    99: (23, 49, 75), 139: (27, 55, 83, 111),
}


def rmqr_matrix(width, height, version_index, high, codewords):
    matrix = Matrix(width, height)
    for x in range(width):
        matrix.fixed(x, 0, 1 - x % 2)
        matrix.fixed(x, height - 1, 1 - x % 2)
    for x in (0, *RMQR_ALIGNMENT[width], width - 1):
        for y in range(height):
            matrix.fixed(x, y, 1 - y % 2)
        if x not in (0, width - 1):
            matrix.rings(x, 1, (0, 1))
            matrix.rings(x, height - 2, (0, 1))
    matrix.rings(3, 3, (1, 1, 0, 1))
    matrix.rings(width - 3, height - 3, (1, 0, 1))
    matrix.fixed(0, height - 2, 1)
    matrix.fixed(1, height - 2, 0)
    matrix.fixed(1, height - 1, 1)
    matrix.fixed(width - 2, 0, 1)
    matrix.fixed(width - 2, 1, 0)
    matrix.fixed(width - 1, 1, 1)

    for y in range(7):
        matrix.fixed(7, y, 0)
    if height > 7:
        for x in range(8):
            matrix.fixed(x, 7, 0)
    format_bits = bch(version_index | (32 if high else 0), 0x1f25, 12)
    left, right = format_bits ^ 0x1fab2, format_bits ^ 0x20a7b
    for index in range(18):
        matrix.fixed(8 + index // 5, 1 + index % 5, bit(left, index))
        x = width - 8 + (index // 5 if index < 15 else index - 12)
        y = height - 6 + (index % 5 if index < 15 else 0)
        matrix.fixed(x, y, bit(right, index))
    matrix.place(codewords, True)
    matrix.mask(MASKS[4])
    return bytes(matrix.modules)
