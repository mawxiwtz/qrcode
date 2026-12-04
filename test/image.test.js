import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { encode } from '@moonglow/qrcode/core';
import { renderPng, renderPngAsync } from '@moonglow/qrcode/render/png';
import { renderSvg } from '@moonglow/qrcode/render/svg';

const matrix = { width: 3, height: 2, modules: Uint8Array.of(0, 1, 1, 1, 0, 1), quietZone: 1 };

function decodePng(bytes) {
    const png = Buffer.from(bytes);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const chunks = new Map();
    for (let offset = 8; offset < png.length;) {
        const length = png.readUInt32BE(offset);
        const kind = png.toString('ascii', offset + 4, offset + 8);
        chunks.set(kind, png.subarray(offset + 8, offset + 8 + length));
        offset += 12 + length;
    }
    const header = chunks.get('IHDR');
    assert.deepEqual([...header.subarray(8)], [1, 3, 0, 0, 0]);
    const width = header.readUInt32BE(0);
    const height = header.readUInt32BE(4);
    const stride = 1 + Math.ceil(width / 8);
    const scanlines = inflateSync(chunks.get('IDAT'));
    assert.equal(scanlines.length, stride * height);
    const rows = [];
    for (let y = 0; y < height; y++) {
        const offset = y * stride;
        assert.equal(scanlines[offset], 0);
        let row = '';
        for (let x = 0; x < width; x++) row += (scanlines[offset + 1 + (x >>> 3)] >>> (7 - (x % 8))) & 1;
        rows.push(row);
    }
    return { width, height, rows, chunks };
}

test('PNG encodes both palette colors and alpha values and scales the QR matrix', () => {
    const options = { zeroColor: '#f308', oneColor: '#12345620', scale: 2 };
    const { width, height, rows, chunks } = decodePng(renderPng(matrix, options));
    assert.equal(width, 10);
    assert.equal(height, 8);
    assert.deepEqual([...chunks.keys()], ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
    assert.deepEqual([...chunks.get('PLTE')], [255, 51, 0, 0x12, 0x34, 0x56]);
    assert.deepEqual([...chunks.get('tRNS')], [136, 32]);
    assert.deepEqual(rows, [
        '0000000000',
        '0000000000',
        '0000111100',
        '0000111100',
        '0011001100',
        '0011001100',
        '0000000000',
        '0000000000'
    ]);
});

test('PNG handles an inverted margin, defaults, and multiple DEFLATE blocks', () => {
    const inverted = decodePng(renderPng(matrix, { scale: 1, transparent: true, invert: true }));
    assert.deepEqual([...inverted.chunks.get('tRNS')], [0]);
    assert.deepEqual(inverted.rows, ['11111', '11001', '10101', '11111']);
    const oneTransparent = decodePng(renderPng(matrix, { scale: 1, oneColor: 'transparent' }));
    assert.deepEqual([...oneTransparent.chunks.get('tRNS')], [255, 0]);
    const large = decodePng(renderPng(encode({ kind: 'text', value: 'A' }, { version: 40 })));
    assert.equal(large.width, (177 + 8) * 8);
    assert.ok(!large.chunks.has('tRNS'));
    assert.deepEqual([...large.chunks.get('PLTE')], [255, 255, 255, 0, 0, 0]);
    assert.throws(() => renderPng(matrix, { scale: 0 }), RangeError);
    assert.throws(() => renderPng(matrix, { scale: 4096 }), RangeError);
});

test('SVG merges adjacent squares, omits transparent areas, and preserves two alpha values', () => {
    const solid = { width: 3, height: 2, modules: new Uint8Array(6).fill(1), quietZone: 0 };
    const compact = renderSvg(solid, { transparent: true });
    assert.match(compact, /viewBox="0 0 3 2"/);
    assert.match(compact, /<path d="M0 0h3v2H0z"\/>/);
    assert.equal(compact.split('<path').length, 2);

    const svg = renderSvg(matrix, { zeroColor: '#f308', oneColor: '#12345620' });
    assert.match(svg, /viewBox="0 0 5 4"/);
    assert.match(svg, /fill="#f30" fill-opacity="\.5333"/);
    assert.match(svg, /fill="#123456" fill-opacity="\.1255"/);
    assert.equal(svg.split('<path').length, 3);
    assert.doesNotMatch(svg, /d="M0 0h5v4H0z"/);
    assert.doesNotMatch(renderSvg(matrix, { oneColor: 'transparent' }), /<path d=/);
});

test('image renderers validate color syntax', () => {
    for (const render of [renderPng, renderSvg]) {
        assert.throws(() => render(matrix, { oneColor: '#ggg' }), TypeError);
        assert.throws(() => render(matrix, { zeroColor: '#fff', transparent: true }), /fully transparent/);
        assert.doesNotThrow(() => render(matrix, { zeroColor: '#fff0', transparent: true }));
    }
});

test('compressed PNG preserves palette, transparency, and unfiltered scanlines', async () => {
    const symbol = encode({ kind: 'text', value: '日本' }, { version: 10 });
    const options = { zeroColor: 'transparent', oneColor: '#6af8', invert: true };
    const stored = renderPng(symbol, options);
    const compressed = await renderPngAsync(symbol, options);
    assert.ok(compressed.length < stored.length / 4);
    const before = decodePng(stored);
    const after = decodePng(compressed);
    before.chunks.delete('IDAT');
    after.chunks.delete('IDAT');
    assert.deepEqual(after, before);
});

test('async PNG falls back to stored data without CompressionStream', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'CompressionStream');
    Object.defineProperty(globalThis, 'CompressionStream', { value: undefined, configurable: true });
    try {
        assert.deepEqual(await renderPngAsync(matrix), renderPng(matrix));
    } finally {
        Object.defineProperty(globalThis, 'CompressionStream', descriptor);
    }
});

test('PNG fits the requested pixel canvas and derives a missing dimension from the quiet-zone setting', async () => {
    const options = { width: 8, height: 8, includeQuietZone: false, invert: true };
    const expectedRows = [
        '00000000',
        '11100000',
        '11100000',
        '11100000',
        '00011000',
        '00011000',
        '00000000',
        '00000000'
    ];
    for (const render of [renderPng, renderPngAsync]) {
        const result = decodePng(await render(matrix, options));
        assert.deepEqual([result.width, result.height], [8, 8]);
        assert.deepEqual(result.rows, expectedRows);
    }

    const withMargin = decodePng(renderPng(matrix, { width: 15 }));
    const withoutMargin = decodePng(renderPng(matrix, { width: 15, includeQuietZone: false }));
    assert.equal(withMargin.height, 12);
    assert.equal(withoutMargin.height, 10);
    assert.throws(() => renderPng(matrix, { width: 2, height: 2 }), /one pixel per module/);
    assert.throws(() => renderPng(matrix, { width: 15, scale: 2 }), /cannot be combined/);
});

test('SVG sets pixel dimensions and preserves the aspect ratio with optional colored padding', () => {
    const options = { width: 12, height: 12, includeQuietZone: false };
    const svg = renderSvg(matrix, { ...options, zeroColor: '#fff8', oneColor: '#0008' });
    assert.match(svg, /width="12" height="12" viewBox="0 -0.5 3 3"/);
    assert.match(svg, /fill-opacity="\.5333" fill-rule="evenodd" d="M0 -0.5h3v3H0zM0 0h3v2H0z"/);
    assert.doesNotMatch(renderSvg(matrix, { ...options, transparent: true }), /fill-rule="evenodd"/);
    assert.match(renderSvg(matrix, { height: 12 }), /width="15" height="12" viewBox="0 0 5 4"/);
    assert.throws(() => renderSvg(matrix, { width: 1.5 }), /positive integers/);
});
