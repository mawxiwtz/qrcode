#!/usr/bin/env python3
"""Generate a QR Model 2 or rMQR symbol with Python's standard library."""

import argparse
from pathlib import Path
import re
import sys

from qr_core import encode
from qr_render import MAX_SAFE_INTEGER, render_png, render_svg, render_text


class ArgumentParser(argparse.ArgumentParser):
    def error(self, message):
        raise ValueError(message)


def pixel_dimension(value, option):
    if value is None:
        return None
    if not re.fullmatch(r'[0-9]+', value):
        raise ValueError(f'{option} must be a positive integer in pixels')
    # Strip leading zeroes before converting a potentially very long argument.
    digits = value.lstrip('0')
    if not digits or len(digits) > 16 or int(digits) > MAX_SAFE_INTEGER:
        raise ValueError(f'{option} must be a positive integer in pixels')
    return int(digits)


def parse_args(argv):
    parser = ArgumentParser(prog='qrcode', allow_abbrev=False)
    parser.add_argument('data', nargs='?', help='text to encode (default: read UTF-8 from standard input until EOF)')
    parser.add_argument('--binary', action='store_true', help='read raw bytes from standard input')
    parser.add_argument('-o', '--output', metavar='FILE', help='write output to a file')
    parser.add_argument('-f', '--format', default='text', choices=('text', 'png', 'svg'))
    parser.add_argument('-W', '--width', metavar='PX', help='PNG or SVG width')
    parser.add_argument('-H', '--height', metavar='PX', help='PNG or SVG height')
    parser.add_argument('-C', '--compression-level', metavar='0-9', help='PNG compression level')
    parser.add_argument('-t', '--transparent', action='store_true', help='make zero modules transparent')
    parser.add_argument('--zero-color', help='PNG or SVG color for modules with value 0')
    parser.add_argument('--one-color', help='PNG or SVG color for modules with value 1')
    parser.add_argument('-s', '--symbology', default='qr-model2', choices=('qr-model2', 'rmqr'))
    parser.add_argument('--version', metavar='SIZE', help='Model 2 version 1–40 or rMQR size such as R7x43')
    parser.add_argument('-v', action='store_true', help='show text output details on stderr')
    parser.add_argument('-e', '--error-correction', default='M', metavar='LEVEL', help='L, M, Q, H (rMQR: M or H)')
    parser.add_argument('--zero', help='text for a light module')
    parser.add_argument('--one', help='text for a dark module')
    parser.add_argument('-i', '--invert', action='store_true', help='swap zero and one, including the margin')
    parser.add_argument('-N', '--no-quiet-zone', action='store_true', help='omit the margin')
    args = parser.parse_args(argv)
    if args.binary and args.data is not None:
        parser.error('--binary requires standard input and cannot be used with a data argument')
    return args


def read_stdin(binary):
    # Model 2 can store up to 2953 raw bytes or 7089 text code units (up to three UTF-8 bytes each).
    max_bytes = 2953 if binary else 7089 * 3
    data = sys.stdin.buffer.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError('Payload exceeds QR code capacity')
    return data if binary else data.decode('utf-8')


def generate(args):
    is_text = args.format == 'text'
    if is_text and (args.width is not None or args.height is not None):
        raise ValueError('--width and --height require PNG or SVG output')
    width = pixel_dimension(args.width, '--width')
    height = pixel_dimension(args.height, '--height')
    compression = args.compression_level
    if compression is not None:
        if args.format != 'png':
            raise ValueError('--compression-level requires PNG output')
        if not re.fullmatch(r'[0-9]', compression):
            raise ValueError('--compression-level must be an integer from 0 to 9')
    if is_text and (args.transparent or args.zero_color is not None or args.one_color is not None):
        raise ValueError('--transparent, --zero-color, and --one-color require PNG or SVG output')
    if not is_text and (args.zero is not None or args.one is not None):
        raise ValueError('--zero and --one require text output')

    version = args.version
    if args.symbology == 'qr-model2' and version is not None:
        digits = version.lstrip('0')
        version = int(digits) if re.fullmatch(r'[0-9]{1,2}', digits) else 0
    data = args.data if args.data is not None else read_stdin(args.binary)
    symbol = encode(data, symbology=args.symbology, version=version,
                    error_correction=args.error_correction)

    include_quiet_zone = not args.no_quiet_zone
    if is_text:
        zero = args.zero if args.zero is not None else '  '
        one = args.one if args.one is not None else '@@'
        if args.invert:
            zero, one = one, zero
        result = render_text(symbol, zero=zero, one=one, include_quiet_zone=include_quiet_zone)
        return symbol, data, (result + '\n').encode('utf-8')

    options = {
        'width': width, 'height': height,
        'zero_color': args.zero_color,
        'one_color': args.one_color if args.one_color is not None else '#000',
        'transparent': args.transparent, 'invert': args.invert,
        'include_quiet_zone': include_quiet_zone,
    }
    if args.format == 'png':
        output = render_png(symbol, compression_level=6 if compression is None else int(compression), **options)
    else:
        output = render_svg(symbol, **options).encode('utf-8')
    return symbol, data, output


def main(argv=None):
    try:
        args = parse_args(argv)
        symbol, data, output = generate(args)
        if args.output is None:
            sys.stdout.buffer.write(output)
        else:
            Path(args.output).write_bytes(output)
        if args.format == 'text' and args.v:
            rectangular = symbol.symbology == 'rmqr'
            standard = 'ISO/IEC 23941:2022' if rectangular else 'ISO/IEC 18004:2024'
            version_label = 'Symbol size' if rectangular else 'Version'
            input_label = 'Input bytes' if args.binary else 'Input bytes (UTF-8)'
            byte_count = len(data) if args.binary else len(data.encode('utf-8'))
            print(
                f'Symbology: {symbol.symbology}\nStandard: {standard}\n'
                f'{version_label}: {symbol.version}\nError correction: {symbol.error_correction}\n'
                f'Width: {symbol.width} modules\nHeight: {symbol.height} modules\n'
                f'{input_label}: {byte_count}',
                file=sys.stderr,
            )
    except (OSError, ValueError) as error:
        print(f'qrcode: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
