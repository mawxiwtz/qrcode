import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { encode } from '@moonglow/qrcode';
import { renderPng, renderPngAsync } from '@moonglow/qrcode/render/png';
import { renderSvg } from '@moonglow/qrcode/render/svg';
import { renderText } from '@moonglow/qrcode/render/text';

const bundle = readFileSync(new URL('../dist/umd/qrcode.umd.min.js', import.meta.url), 'utf8');

test('UMD exposes the browser global and produces the same output as ESM', async () => {
    const browser = { Blob, CompressionStream, Response, TextEncoder };
    runInNewContext(bundle, browser);
    const qr = browser.QRCode;
    const input = '日本語';
    for (const options of [{}, { symbology: 'rmqr', version: 'R13x77' }]) {
        const expected = encode(input, options);
        const actual = qr.encode(input, options);
        assert.deepEqual(Array.from(actual.modules), Array.from(expected.modules));
        assert.equal(qr.renderText(actual), renderText(expected));
        assert.equal(qr.renderSvg(actual), renderSvg(expected));
        assert.deepEqual(Uint8Array.from(qr.renderPng(actual)), renderPng(expected));
        assert.deepEqual(Uint8Array.from(await qr.renderPngAsync(actual)), await renderPngAsync(expected));
    }
});

test('UMD accepts Uint8Array input created outside its execution context', () => {
    const browser = {};
    runInNewContext(bundle, browser);
    const input = new Uint8Array([0, 49, 255, 10]);
    const expected = encode(input);
    const actual = browser.QRCode.encode(input);
    assert.deepEqual(Array.from(actual.modules), Array.from(expected.modules));
});

test('UMD registers its exports with an AMD loader', () => {
    const exports = {};
    function define(dependencies, factory) {
        assert.deepEqual(Array.from(dependencies), ['exports']);
        factory(exports);
    }
    define.amd = {};
    runInNewContext(bundle, { define });
    assert.equal(typeof exports.encode, 'function');
    assert.equal(typeof exports.QrEncodeError, 'function');
    assert.equal(typeof exports.renderPng, 'function');
});
