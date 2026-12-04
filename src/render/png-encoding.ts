import type { ModuleMatrix } from '../core.js';
import { imageLayout, imageSize } from './image.js';
import type { PngRenderOptions } from './png.js';

const blockLimit = 65535;
const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const crcTable = Uint32Array.from({ length: 256 }, (_value, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return crc;
});

function chunk(type: string, data: Uint8Array): Uint8Array {
    const result = new Uint8Array(data.length + 12);
    const view = new DataView(result.buffer);
    view.setUint32(0, data.length);
    for (let index = 0; index < 4; index++) result[4 + index] = type.charCodeAt(index);
    result.set(data, 8);
    let crc = 0xffffffff;
    for (let index = 4; index < result.length - 4; index++) {
        crc = (crc >>> 8) ^ crcTable[(crc ^ result[index]) & 255];
    }
    view.setUint32(result.length - 4, crc ^ 0xffffffff);
    return result;
}

/** A zlib stream with stored DEFLATE blocks, usable without a host compression API. */
function storeDeflate(data: Uint8Array): Uint8Array {
    const result = new Uint8Array(6 + data.length + 5 * Math.ceil(data.length / blockLimit));
    result.set([0x78, 0x01]);
    const view = new DataView(result.buffer);
    let write = 2;
    let a = 1;
    let b = 0;
    for (let offset = 0; offset < data.length; offset += blockLimit) {
        const block = data.subarray(offset, offset + blockLimit);
        result[write++] = Number(offset + block.length === data.length);
        view.setUint16(write, block.length, true);
        view.setUint16(write + 2, block.length ^ 0xffff, true);
        write += 4;
        result.set(block, write);
        write += block.length;
        for (const byte of block) {
            a = (a + byte) % 65521;
            b = (b + a) % 65521;
        }
    }
    view.setUint32(write, (b << 16) | a);
    return result;
}

export function preparePng(matrix: ModuleMatrix, options: PngRenderOptions) {
    const { scale = 8 } = options;
    if (!Number.isSafeInteger(scale) || scale < 1) throw new RangeError('PNG scale must be a positive integer');
    const layout = imageLayout(matrix, options);
    const size = imageSize(layout, options.width, options.height);
    if (size && options.scale !== undefined) {
        throw new RangeError('PNG scale cannot be combined with width or height');
    }
    const width = size?.width ?? layout.width * scale;
    const height = size?.height ?? layout.height * scale;
    if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width < 1 ||
        height < 1 ||
        width > 4096 ||
        height > 4096
    ) {
        throw new RangeError('PNG dimensions must be between 1 and 4096 pixels per side');
    }
    const fit = Math.min(width / layout.width, height / layout.height);
    if (fit < 1) throw new RangeError('PNG requires at least one pixel per module');
    const left = Math.floor((width - Math.round(layout.width * fit)) / 2);
    const top = Math.floor((height - Math.round(layout.height * fit)) / 2);
    const stride = 1 + Math.ceil(width / 8); // Filter type 0 (None), followed by packed pixels.
    const scanlines = new Uint8Array(stride * height);
    for (let y = 0; y < layout.height; y++) {
        const firstRow = (top + Math.round(y * fit)) * stride;
        const endRow = (top + Math.round((y + 1) * fit)) * stride;
        for (const [start, end] of layout.runs(y, 1)) {
            const lastPixel = left + Math.round(end * fit);
            for (let x = left + Math.round(start * fit); x < lastPixel; x++) {
                scanlines[firstRow + 1 + (x >>> 3)] |= 0x80 >>> (x % 8);
            }
        }
        for (let row = firstRow + stride; row < endRow; row += stride) {
            scanlines.copyWithin(row, firstRow, firstRow + stride);
        }
    }

    const header = new Uint8Array(13);
    const sizes = new DataView(header.buffer);
    sizes.setUint32(0, width);
    sizes.setUint32(4, height);
    header.set([1, 3], 8); // One-bit indexed color.
    const [zero, one] = layout.palette;
    const parts = [
        signature,
        chunk('IHDR', header),
        chunk('PLTE', Uint8Array.of(zero[0], zero[1], zero[2], one[0], one[1], one[2])),
    ];
    if (one[3] !== 255) {
        parts.push(chunk('tRNS', Uint8Array.of(zero[3], one[3])));
    } else if (zero[3] !== 255) {
        parts.push(chunk('tRNS', Uint8Array.of(zero[3])));
    }
    function finish(compressed?: Uint8Array): Uint8Array {
        const storedSize = 6 + scanlines.length + 5 * Math.ceil(scanlines.length / blockLimit);
        const imageData = compressed && compressed.length < storedSize ? compressed : storeDeflate(scanlines);
        return concatenate([...parts, chunk('IDAT', imageData), chunk('IEND', new Uint8Array())]);
    }

    return { scanlines, finish };
}

function concatenate(parts: readonly Uint8Array[]): Uint8Array {
    const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}
