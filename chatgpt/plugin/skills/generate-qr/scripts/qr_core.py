"""Encode text or raw bytes as QR Model 2 or rMQR."""

from dataclasses import dataclass
from functools import lru_cache
import re

from qr_matrix import qr_matrix, rmqr_matrix
from qr_tables import (
    QR_BLOCKS, QR_DATA, QR_TOTAL, RMQR_ALPHANUMERIC_COUNT, RMQR_BLOCKS,
    RMQR_BYTE_COUNT, RMQR_DATA, RMQR_HEIGHTS, RMQR_NUMERIC_COUNT,
    RMQR_TOTAL, RMQR_WIDTHS,
)

ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
RMQR_VERSIONS = tuple(f'R{h}x{w}' for h, w in zip(RMQR_HEIGHTS, RMQR_WIDTHS))
RMQR_BY_AREA = sorted(
    range(len(RMQR_VERSIONS)), key=lambda i: (RMQR_HEIGHTS[i] * RMQR_WIDTHS[i], RMQR_WIDTHS[i]),
)


@dataclass(frozen=True)
class ModuleMatrix:
    width: int
    height: int
    modules: bytes
    quiet_zone: int


@dataclass(frozen=True)
class QrSymbol(ModuleMatrix):
    symbology: str
    version: int | str
    error_correction: str


class QrEncodeError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def append_bits(bits, value, count):
    bits.extend((value >> i) & 1 for i in range(count - 1, -1, -1))


def multiply(left, right):
    product = 0
    while right:
        if right & 1:
            product ^= left
        left <<= 1
        if left & 0x100:
            left ^= 0x11d
        right >>= 1
    return product


@lru_cache(maxsize=None)
def generator_polynomial(degree):
    # Monic generator with roots alpha^0 through alpha^(degree-1).
    generator = [1]
    root = 1
    for _ in range(degree):
        coefficients = [0] * (len(generator) + 1)
        for index, value in enumerate(generator):
            coefficients[index] ^= value
            coefficients[index + 1] ^= multiply(value, root)
        generator = coefficients
        root = multiply(root, 2)
    return generator


def make_codewords(bits, terminator, capacity, total, blocks):
    append_bits(bits, 0, min(terminator, capacity * 8 - len(bits)))
    append_bits(bits, 0, -len(bits) % 8)
    data = bytearray(capacity)
    for index, value in enumerate(bits):
        data[index // 8] |= value << (7 - index % 8)
    pad = 0xec
    for index in range(len(bits) // 8, capacity):
        data[index] = pad
        pad ^= 0xfd

    degree = (total - capacity) // blocks
    generator = generator_polynomial(degree)
    short_length, long_blocks = divmod(capacity, blocks)
    short_blocks = blocks - long_blocks
    result = bytearray(total)
    offset = 0
    for block in range(blocks):
        length = short_length + (block >= short_blocks)
        remainder = bytearray(degree + 1)
        for index, value in enumerate(data[offset:offset + length]):
            position = index * blocks + block if index < short_length else capacity - blocks + block
            result[position] = value
            factor = value ^ remainder[0]
            for coefficient in range(degree):
                remainder[coefficient] = remainder[coefficient + 1] ^ multiply(generator[coefficient + 1], factor)
        offset += length
        result[capacity + block::blocks] = remainder[:degree]
    return result


def prepare_input(data):
    if isinstance(data, bytes):
        return 'byte', data, False
    if not isinstance(data, str):
        raise QrEncodeError('INVALID_INPUT', 'Expected a text string or bytes payload')
    if len(data.encode('utf-16-le', errors='surrogatepass')) // 2 > 7089:
        raise QrEncodeError('CAPACITY_EXCEEDED', 'Payload exceeds QR code capacity')
    if re.fullmatch(r'[0-9]+', data):
        return 'numeric', data, False
    if data and all(character in ALPHABET for character in data):
        return 'alphanumeric', data, False
    try:
        encoded = data.encode('utf-8')
    except UnicodeEncodeError as error:
        raise QrEncodeError('INVALID_INPUT', 'Text contains an unpaired UTF-16 surrogate') from error
    return 'byte', encoded, bool(data) and not data.isascii()


def payload_bits(mode, data, utf8, mode_width, count_width):
    bits = []
    if utf8:
        append_bits(bits, 7, mode_width)
        append_bits(bits, 26, 8)
    append_bits(bits, {'numeric': 1, 'alphanumeric': 2, 'byte': mode_width}[mode], mode_width)
    append_bits(bits, len(data), count_width)
    if mode == 'numeric':
        for index in range(0, len(data), 3):
            group = data[index:index + 3]
            append_bits(bits, int(group), len(group) * 3 + 1)
    elif mode == 'alphanumeric':
        for index in range(0, len(data), 2):
            first = ALPHABET.index(data[index])
            if index + 1 < len(data):
                append_bits(bits, 45 * first + ALPHABET.index(data[index + 1]), 11)
            else:
                append_bits(bits, first, 6)
    else:
        for value in data:
            append_bits(bits, value, 8)
    return bits


def encode(data, *, symbology='qr-model2', version=None, error_correction='M'):
    """Return the selected QR symbol and its row-major binary module matrix."""
    if symbology not in ('qr-model2', 'rmqr'):
        raise QrEncodeError('INVALID_OPTIONS', 'Unsupported QR symbology')
    rectangular = symbology == 'rmqr'
    levels = ('M', 'H') if rectangular else ('L', 'M', 'Q', 'H')
    if error_correction not in levels:
        raise QrEncodeError('INVALID_OPTIONS', 'Error correction level is unavailable for this symbology')
    level = levels.index(error_correction)
    candidates = RMQR_BY_AREA if rectangular else range(40)
    if version is not None:
        if rectangular and version in RMQR_VERSIONS:
            candidates = [RMQR_VERSIONS.index(version)]
        elif not rectangular and type(version) is int and 1 <= version <= 40:
            candidates = [version - 1]
        else:
            raise QrEncodeError('INVALID_OPTIONS', 'Invalid version for this symbology')

    mode, payload, utf8 = prepare_input(data)
    count = len(payload)
    data_bits = {'numeric': (count * 10 + 2) // 3, 'alphanumeric': (count * 11 + 1) // 2, 'byte': count * 8}[mode]
    mode_width = 3 if rectangular else 4
    header_and_data = mode_width + (mode_width + 8 if utf8 else 0) + data_bits
    counts = {'numeric': RMQR_NUMERIC_COUNT, 'alphanumeric': RMQR_ALPHANUMERIC_COUNT, 'byte': RMQR_BYTE_COUNT}
    capacities = (RMQR_DATA if rectangular else QR_DATA)[level]
    totals = RMQR_TOTAL if rectangular else QR_TOTAL
    blocks = (RMQR_BLOCKS if rectangular else QR_BLOCKS)[level]
    for index in candidates:
        if rectangular:
            count_width = counts[mode][index]
        else:
            group = 0 if index < 9 else 1 if index < 26 else 2
            count_width = {'numeric': 10 + 2 * group, 'alphanumeric': 9 + 2 * group, 'byte': 16 if group else 8}[mode]
        capacity = capacities[index]
        if count >= 2 ** count_width or header_and_data + count_width > capacity * 8:
            continue
        codewords = make_codewords(
            payload_bits(mode, payload, utf8, mode_width, count_width),
            mode_width, capacity, totals[index], blocks[index],
        )
        if rectangular:
            width, height = RMQR_WIDTHS[index], RMQR_HEIGHTS[index]
            modules = rmqr_matrix(width, height, index, level == 1, codewords)
            return QrSymbol(width, height, modules, 2, symbology, RMQR_VERSIONS[index], error_correction)
        selected_version = index + 1
        size = selected_version * 4 + 17
        modules = qr_matrix(selected_version, level, codewords)
        return QrSymbol(size, size, modules, 4, symbology, selected_version, error_correction)
    raise QrEncodeError('CAPACITY_EXCEEDED', 'Payload does not fit the requested QR options')
