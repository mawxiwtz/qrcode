import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encode as encodeFromRoot, QrEncodeError as ErrorFromRoot } from '@moonglow/qrcode';
import { encode, QrEncodeError } from '@moonglow/qrcode/core';
import { renderText } from '@moonglow/qrcode/render/text';

const text = (value) => ({ kind: 'text', value });
const bytes = (length) => ({ kind: 'bytes', value: new Uint8Array(length) });

function assertMatrix(symbol, dump) {
    // Reference vectors from Zint's hexadecimal module dump.
    const rows = dump
        .trim()
        .split('\n')
        .map((row) =>
            row
                .replace(/\s/g, '')
                .split('')
                .map((digit) => Number.parseInt(digit, 16).toString(2).padStart(4, '0'))
                .join('')
                .slice(0, symbol.width)
        );
    assert.equal(rows.length, symbol.height);
    assert.equal([...symbol.modules].join(''), rows.join(''));
}

test('Model 2 matches an independent reference matrix', () => {
    assertMatrix(
        encode(text('HELLO'), { version: 1, errorCorrection: 'M' }),
        `
FE 5B F8
82 8A 08
BA 4A E8
BA 02 E8
BA 9A E8
82 52 08
FE AB F8
00 00 00
AA 68 90
CC D5 08
F7 F7 40
F5 5D F0
37 D7 28
00 A2 28
FE 68 A0
82 62 38
BA CA A8
BA 15 50
BA F7 28
82 3D D8
FE D7 28
`
    );
});

test('rMQR matches reference matrices for alphanumeric and UTF-8 ECI data', () => {
    assertMatrix(
        encode(text('HEL'), { symbology: 'rmqr', version: 'R7x43' }),
        `
FE AA AE AA AA E
82 51 FB 4C D8 A
BA BB 4F 06 5F E
BA 66 60 DE 62 2
BA 3D 9E A1 52 A
82 F1 1B F3 FA 2
FE AA AE AA AB E
`
    );
    assertMatrix(
        encode(text('日本'), {
            symbology: 'rmqr',
            version: 'R13x43',
            errorCorrection: 'H'
        }),
        `
FE AA AE AA AA E
82 75 EB 59 61 2
BA 85 CE 25 FD A
BA 1C B2 F4 66 8
BA F3 EE 93 BC A
82 E5 82 36 B5 0
FE 3A E6 F4 BD 2
00 92 28 A7 1D 0
DE DF 6F 7C FB E
69 DF 5A C1 8E 2
A5 CB 6F 09 8A A
A9 8B BA 2C FA 2
EA AA AE AA AB E
`
    );
});

test('version selection uses the encoded payload and respects explicit versions', () => {
    assert.equal(encode(bytes(14)).version, 1);
    assert.equal(encode(bytes(15)).version, 2);
    assert.equal(encode(text('1'.repeat(34))).version, 1);
    assert.equal(encode(text('日'.repeat(4))).version, 1);
    assert.equal(encode(text('日'.repeat(5))).version, 2);
    assert.equal(encode(text('A'), { version: 7 }).width, 45);
    assert.equal(encode(bytes(6), { symbology: 'rmqr' }).version, 'R11x27');
    assert.equal(encode(bytes(1), { symbology: 'rmqr', version: 'R17x139' }).width, 139);
});

test('capacity limits and invalid options report stable error codes', () => {
    const capacityError = { name: 'QrEncodeError', code: 'CAPACITY_EXCEEDED' };
    assert.throws(() => encode(bytes(15), { version: 1 }), capacityError);
    assert.throws(() => encode(bytes(6), { symbology: 'rmqr', version: 'R7x43' }), capacityError);
    assert.equal(encode(text('1'.repeat(7089)), { errorCorrection: 'L' }).version, 40);
    assert.throws(() => encode(text('1'.repeat(7090)), { errorCorrection: 'L' }), capacityError);
    assert.equal(encode(bytes(2953), { errorCorrection: 'L' }).version, 40);
    assert.throws(() => encode(bytes(2954), { errorCorrection: 'L' }), capacityError);
    assert.equal(encode(bytes(150), { symbology: 'rmqr' }).version, 'R17x139');
    assert.throws(() => encode(bytes(151), { symbology: 'rmqr' }), capacityError);
    assert.throws(() => encode(text('A'), { version: 1.5 }), { code: 'INVALID_OPTIONS' });
    assert.throws(() => encode(text('A'), { symbology: 'rmqr', version: 'R7x27' }), { code: 'INVALID_OPTIONS' });
    assert.throws(() => encode(text('A'), { symbology: 'rmqr', errorCorrection: 'L' }), { code: 'INVALID_OPTIONS' });
    assert.throws(() => encode(text('\ud800')), { code: 'INVALID_INPUT' });
    assert.throws(() => encode({ kind: 'bytes', value: new Uint16Array(1) }), { code: 'INVALID_INPUT' });
});

test('all supported versions and correction levels produce a binary matrix', () => {
    for (let version = 1; version <= 40; version++) {
        for (const errorCorrection of ['L', 'M', 'Q', 'H']) {
            const symbol = encode(text('1'), { version, errorCorrection });
            assert.equal(symbol.width, version * 4 + 17);
            assert.equal(symbol.height, symbol.width);
            assert.equal(symbol.modules.length, symbol.width * symbol.height);
            assert.ok(symbol.modules.every((value) => value === 0 || value === 1));
        }
    }
    for (const height of [7, 9, 11, 13, 15, 17]) {
        const widths = height === 11 || height === 13 ? [27, 43, 59, 77, 99, 139] : [43, 59, 77, 99, 139];
        for (const width of widths) {
            for (const errorCorrection of ['M', 'H']) {
                const symbol = encode(text('1'), {
                    symbology: 'rmqr',
                    version: `R${height}x${width}`,
                    errorCorrection
                });
                assert.equal(symbol.width, width);
                assert.equal(symbol.height, height);
                assert.equal(symbol.modules.length, width * height);
                assert.ok(symbol.modules.every((value) => value === 0 || value === 1));
            }
        }
    }
});

test('text rendering preserves spaces and supports custom tokens and margins', () => {
    const matrix = { width: 2, height: 1, modules: Uint8Array.of(1, 0), quietZone: 1 };
    assert.equal(renderText(matrix), '        \n  @@    \n        ');
    assert.equal(renderText(matrix, { zero: '.', one: 'X' }), '....\n.X..\n....');
    assert.equal(renderText(matrix, { zero: '0', one: '1', includeQuietZone: false }), '10');
    assert.throws(() => renderText(matrix, { one: '\n' }), TypeError);
});

test('package root exposes the same core API as the core entry point', () => {
    assert.equal(encodeFromRoot, encode);
    assert.equal(ErrorFromRoot, QrEncodeError);
    assert.throws(() => encodeFromRoot(bytes(3000)), ErrorFromRoot);
});
