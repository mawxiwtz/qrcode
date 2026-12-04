import { appendBits, makeCodewords } from './codewords.js';
import { qrMatrix, rmqrMatrix } from './matrix.js';
import {
    qrBlocks,
    qrData,
    qrTotal,
    rmqrAlphanumericCount,
    rmqrBlocks,
    rmqrByteCount,
    rmqrData,
    rmqrHeights,
    rmqrNumericCount,
    rmqrTotal,
    rmqrWidths,
} from './tables.js';

export type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';
export type RmqrErrorCorrection = 'M' | 'H';
export type RmqrVersion = `R${7 | 9 | 11 | 13 | 15 | 17}x${43 | 59 | 77 | 99 | 139}` | 'R11x27' | 'R13x27';

export type QrInput =
    { readonly kind: 'text'; readonly value: string } | { readonly kind: 'bytes'; readonly value: Uint8Array };

export type EncodeOptions =
    | { readonly symbology?: 'qr-model2'; readonly version?: number; readonly errorCorrection?: ErrorCorrection }
    | { readonly symbology: 'rmqr'; readonly version?: RmqrVersion; readonly errorCorrection?: RmqrErrorCorrection };

export interface ModuleMatrix {
    readonly width: number;
    readonly height: number;
    /** Row-major modules, with 0 light and 1 dark. Treat this array as read-only. */
    readonly modules: Readonly<Uint8Array>;
    /** Quiet zone on each side, in modules. */
    readonly quietZone: number;
}

export type QrSymbol = ModuleMatrix &
    (
        | { readonly symbology: 'qr-model2'; readonly version: number; readonly errorCorrection: ErrorCorrection }
        | { readonly symbology: 'rmqr'; readonly version: RmqrVersion; readonly errorCorrection: RmqrErrorCorrection }
    );

export type QrEncodeErrorCode = 'INVALID_INPUT' | 'INVALID_OPTIONS' | 'CAPACITY_EXCEEDED';

export class QrEncodeError extends Error {
    constructor(
        readonly code: QrEncodeErrorCode,
        message: string,
    ) {
        super(message);
        this.name = 'QrEncodeError';
    }
}

type Payload =
    | { mode: 'numeric'; data: string; utf8: false }
    | { mode: 'alphanumeric'; data: string; utf8: false }
    | { mode: 'byte'; data: Uint8Array; utf8: boolean };

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

function prepareInput(input: QrInput): Payload {
    if (
        input?.kind === 'bytes' &&
        ArrayBuffer.isView(input.value) &&
        Object.prototype.toString.call(input.value) === '[object Uint8Array]'
    ) {
        return { mode: 'byte', data: input.value, utf8: false };
    }
    if (input?.kind !== 'text' || typeof input.value !== 'string') {
        throw new QrEncodeError('INVALID_INPUT', 'Expected a text string or Uint8Array payload');
    }
    const text = input.value;
    if (text.length > 7089) throw new QrEncodeError('CAPACITY_EXCEEDED', 'Payload exceeds QR code capacity');

    if (text.length > 0 && !/[^0-9]/.test(text)) {
        return { mode: 'numeric', data: text, utf8: false };
    }
    if (text.length > 0 && !/[^0-9A-Z $%*+./:-]/.test(text)) {
        return { mode: 'alphanumeric', data: text, utf8: false };
    }
    // Reject isolated surrogate code units before TextEncoder can replace them.
    if (/[\ud800-\udfff]/u.test(text)) {
        throw new QrEncodeError('INVALID_INPUT', 'Text contains an unpaired UTF-16 surrogate');
    }
    return { mode: 'byte', data: new TextEncoder().encode(text), utf8: /[^\x00-\x7f]/.test(text) };
}

function dataBitLength(payload: Payload): number {
    const count = payload.data.length;
    if (payload.mode === 'numeric') return Math.ceil((count * 10) / 3);
    if (payload.mode === 'alphanumeric') return Math.ceil((count * 11) / 2);
    return count * 8;
}

function payloadBits(payload: Payload, modeWidth: number, countWidth: number): number[] {
    const bits: number[] = [];
    if (payload.utf8) {
        appendBits(bits, 7, modeWidth);
        appendBits(bits, 26, 8);
    }
    const mode = payload.mode === 'numeric' ? 1 : payload.mode === 'alphanumeric' ? 2 : modeWidth;
    appendBits(bits, mode, modeWidth);
    appendBits(bits, payload.data.length, countWidth);
    if (payload.mode === 'numeric') {
        const { data } = payload;
        for (let index = 0; index < data.length; index += 3) {
            const group = data.slice(index, index + 3);
            appendBits(bits, Number(group), group.length * 3 + 1);
        }
    } else if (payload.mode === 'alphanumeric') {
        const { data } = payload;
        for (let index = 0; index < data.length; index += 2) {
            const first = alphabet.indexOf(data[index]);
            if (index + 1 < data.length) {
                appendBits(bits, 45 * first + alphabet.indexOf(data[index + 1]), 11);
            } else {
                appendBits(bits, first, 6);
            }
        }
    } else {
        for (const byte of payload.data) appendBits(bits, byte, 8);
    }
    return bits;
}

const rmqrVersions = rmqrHeights.map((height, index) => `R${height}x${rmqrWidths[index]}` as RmqrVersion);
const rmqrByArea = rmqrVersions
    .map((_version, index) => index)
    .sort(
        (left, right) =>
            rmqrWidths[left] * rmqrHeights[left] - rmqrWidths[right] * rmqrHeights[right] ||
            rmqrWidths[left] - rmqrWidths[right],
    );
const qrBySize = Array.from({ length: 40 }, (_value, index) => index);

export function encode(input: QrInput, options: EncodeOptions = {}): QrSymbol {
    const { symbology = 'qr-model2', version, errorCorrection = 'M' } = options;
    if (symbology !== 'qr-model2' && symbology !== 'rmqr') {
        throw new QrEncodeError('INVALID_OPTIONS', 'Unsupported QR symbology');
    }
    const rectangular = symbology === 'rmqr';
    const level = (rectangular ? ['M', 'H'] : ['L', 'M', 'Q', 'H']).indexOf(errorCorrection);
    if (level < 0) {
        throw new QrEncodeError('INVALID_OPTIONS', 'Error correction level is unavailable for this symbology');
    }

    let candidates = rectangular ? rmqrByArea : qrBySize;
    if (version !== undefined) {
        const index = rectangular
            ? rmqrVersions.indexOf(version as RmqrVersion)
            : typeof version === 'number' && Number.isInteger(version) && version >= 1 && version <= 40
              ? version - 1
              : -1;
        if (index < 0) throw new QrEncodeError('INVALID_OPTIONS', 'Invalid version for this symbology');
        candidates = [index];
    }

    const payload = prepareInput(input);
    const modeWidth = rectangular ? 3 : 4;
    const headerAndData = modeWidth + (payload.utf8 ? modeWidth + 8 : 0) + dataBitLength(payload);
    const capacities = (rectangular ? rmqrData : qrData)[level];
    for (const index of candidates) {
        const group = index < 9 ? 0 : index < 26 ? 1 : 2;
        const countWidth =
            payload.mode === 'numeric'
                ? rectangular
                    ? rmqrNumericCount[index]
                    : 10 + 2 * group
                : payload.mode === 'alphanumeric'
                  ? rectangular
                      ? rmqrAlphanumericCount[index]
                      : 9 + 2 * group
                  : rectangular
                    ? rmqrByteCount[index]
                    : group === 0
                      ? 8
                      : 16;
        const capacity = capacities[index];
        if (payload.data.length >= 2 ** countWidth || headerAndData + countWidth > capacity * 8) continue;

        const codewords = makeCodewords(
            payloadBits(payload, modeWidth, countWidth),
            modeWidth,
            capacity,
            (rectangular ? rmqrTotal : qrTotal)[index],
            (rectangular ? rmqrBlocks : qrBlocks)[level][index],
        );
        if (rectangular) {
            const width = rmqrWidths[index];
            const height = rmqrHeights[index];
            return {
                symbology,
                version: rmqrVersions[index],
                errorCorrection: level === 0 ? 'M' : 'H',
                width,
                height,
                quietZone: 2,
                modules: rmqrMatrix(width, height, index, level === 1, codewords),
            };
        }
        const selectedVersion = index + 1;
        const size = selectedVersion * 4 + 17;
        return {
            symbology,
            version: selectedVersion,
            errorCorrection,
            width: size,
            height: size,
            quietZone: 4,
            modules: qrMatrix(selectedVersion, level, codewords),
        };
    }
    throw new QrEncodeError('CAPACITY_EXCEEDED', 'Payload does not fit the requested QR options');
}
