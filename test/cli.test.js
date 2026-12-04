import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { encode } from '@moonglow/qrcode/core';
import { renderText } from '@moonglow/qrcode/render/text';

const cli = fileURLToPath(new URL('../bin/qrcode.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('CLI writes the rendered symbol to stdout', () => {
    const result = run('--symbology', 'rmqr', '--version', 'R7x43', '--zero=0', '--one=1', '--no-quiet-zone', 'ABC');
    const symbol = encode({ kind: 'text', value: 'ABC' }, { symbology: 'rmqr', version: 'R7x43' });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, renderText(symbol, { zero: '0', one: '1', includeQuietZone: false }) + '\n');
});

test('CLI redirects output to the requested file and reports invalid requests on stderr', () => {
    const directory = mkdtempSync(join(tmpdir(), 'qrcode-cli-'));
    try {
        const file = join(directory, 'output file.txt');
        const result = run('-o', file, '日本語');
        assert.equal(result.status, 0);
        assert.equal(result.stdout, '');
        assert.equal(readFileSync(file, 'utf8'), run('日本語').stdout);

        const overflow = run('--version', '1', '-o', file, 'x'.repeat(100));
        assert.equal(overflow.status, 1);
        assert.equal(overflow.stdout, '');
        assert.match(overflow.stderr, /does not fit/);
        assert.equal(readFileSync(file, 'utf8'), run('日本語').stdout);
        assert.equal(run('one', 'two').status, 1);
        assert.match(run('--help').stdout, /Usage: qrcode/);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('CLI reads UTF-8 from stdin when the text argument is omitted', () => {
    const input = '\uFEFF日本語\0 \r\n';
    const result = spawnSync(process.execPath, [cli, '-v'], { input, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, renderText(encode({ kind: 'text', value: input })) + '\n');
    assert.match(result.stderr, new RegExp(`Input bytes \\(UTF-8\\): ${Buffer.byteLength(input)}`));

    for (const invalid of [Buffer.from([0xff]), Buffer.alloc(7089 * 3 + 1, 48)]) {
        const failure = spawnSync(process.execPath, [cli], { input: invalid, encoding: 'utf8' });
        assert.equal(failure.status, 1);
        assert.equal(failure.stdout, '');
    }
});

test('CLI inverts both the symbol and its margin with either flag', () => {
    const symbol = encode({ kind: 'text', value: 'ABC' });
    const defaultInverted = run('-i', 'ABC');
    assert.equal(defaultInverted.status, 0);
    assert.equal(defaultInverted.stdout, renderText(symbol, { zero: '@@', one: '  ' }) + '\n');

    const customInverted = run('--invert', '--zero=0', '--one=1', 'ABC');
    assert.equal(customInverted.status, 0);
    assert.equal(customInverted.stdout, renderText(symbol, { zero: '1', one: '0' }) + '\n');
});

test('verbose text output reports English details on stderr only', () => {
    const normal = run('日本🙂');
    const verbose = run('-v', '日本🙂');
    assert.equal(normal.status, 0);
    assert.equal(normal.stderr, '');
    assert.equal(verbose.status, 0);
    assert.equal(verbose.stdout, normal.stdout);
    assert.equal(
        verbose.stderr,
        [
            'Symbology: qr-model2',
            'Standard: ISO/IEC 18004:2024',
            'Version: 1',
            'Error correction: M',
            'Width: 21 modules',
            'Height: 21 modules',
            'Input bytes (UTF-8): 10',
            ''
        ].join('\n')
    );

    const directory = mkdtempSync(join(tmpdir(), 'qrcode-cli-'));
    try {
        const file = join(directory, 'output.txt');
        const options = ['--symbology', 'rmqr', '--version', 'R11x27', '-e', 'H'];
        const result = run('-v', ...options, '-o', file, 'ABC');
        assert.equal(result.status, 0);
        assert.equal(result.stdout, '');
        assert.equal(readFileSync(file, 'utf8'), run(...options, 'ABC').stdout);
        assert.equal(
            result.stderr,
            [
                'Symbology: rmqr',
                'Standard: ISO/IEC 23941:2022',
                'Symbol size: R11x27',
                'Error correction: H',
                'Width: 27 modules',
                'Height: 11 modules',
                'Input bytes (UTF-8): 3',
                ''
            ].join('\n')
        );
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('CLI writes PNG bytes and SVG text without verbose details', () => {
    const directory = mkdtempSync(join(tmpdir(), 'qrcode-cli-'));
    try {
        const file = join(directory, 'output.png');
        const args = ['-f', 'png', '-t', '--one-color', '#3267dd80', '-v', 'ABC'];
        const { status, stderr, stdout } = spawnSync(process.execPath, [cli, ...args]);
        assert.equal(status, 0);
        assert.equal(stderr.length, 0);
        assert.deepEqual([...stdout.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
        const written = run('-o', file, ...args);
        assert.equal(written.status, 0);
        assert.equal(written.stdout + written.stderr, '');
        assert.deepEqual(readFileSync(file), stdout);

        const svg = run(
            '--format',
            'svg',
            '--transparent',
            '--one-color',
            '#369',
            '-v',
            '--symbology',
            'rmqr',
            '--version',
            'R7x43',
            'ABC'
        );
        assert.equal(svg.status, 0);
        assert.equal(svg.stderr, '');
        assert.match(svg.stdout, /^<svg .*viewBox="0 0 47 11"/);
        assert.match(svg.stdout, /fill="#369"/);
        assert.ok(svg.stdout.endsWith('</svg>'));
        assert.equal(run('-f', 'text', 'ABC').stdout, run('ABC').stdout);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('CLI rejects invalid formats and incompatible rendering options', () => {
    for (const args of [
        ['-f', 'jpeg'],
        ['-t'],
        ['--one-color', '#aaa'],
        ['-f', 'png', '--one', '+'],
        ['-f', 'svg', '-t', '--zero-color', '#fff']
    ]) {
        const result = run(...args, 'ABC');
        assert.equal(result.status, 1, result.stderr);
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /^qrcode: /);
    }
});

test('CLI PNG compression is enabled by default and accepts levels 0 to 9', () => {
    function png(...options) {
        const result = spawnSync(process.execPath, [cli, '-f', 'png', ...options, 'ABC']);
        assert.equal(result.status, 0, result.stderr.toString());
        return result.stdout;
    }
    const stored = png('--compression-level', '0');
    assert.ok(png().length < stored.length / 4);
    assert.ok(png('--compression-level', '1').length < stored.length / 4);
    assert.ok(png('--compression-level', '9').length < stored.length / 4);

    for (const args of [
        ['-f', 'png', '--compression-level', '10'],
        ['-f', 'png', '--compression-level', '2.5'],
        ['-f', 'svg', '--compression-level', '9'],
        ['--compression-level', '0']
    ]) {
        const result = run(...args, 'ABC');
        assert.equal(result.status, 1);
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /--compression-level/);
    }
});

test('CLI accepts short and long image sizing, quiet zone, and compression flags', () => {
    const png = (...options) => spawnSync(process.execPath, [cli, '-f', 'png', ...options, 'ABC']);
    const short = png('-W', '63', '-H', '84', '-N', '-C', '0');
    const long = png('--width', '63', '--height', '84', '--no-quiet-zone', '--compression-level', '0');
    assert.equal(short.status, 0, short.stderr.toString());
    assert.equal(long.status, 0, long.stderr.toString());
    assert.deepEqual(short.stdout, long.stdout);
    assert.equal(short.stdout.readUInt32BE(16), 63);
    assert.equal(short.stdout.readUInt32BE(20), 84);

    const svg = run('-f', 'svg', '-s', 'rmqr', '--version', 'R7x43', '-W', '86', '-N', 'ABC');
    assert.equal(svg.status, 0, svg.stderr);
    assert.match(svg.stdout, /width="86" height="14" viewBox="0 0 43 7"/);
    assert.equal(run('-N', 'ABC').stdout, run('--no-quiet-zone', 'ABC').stdout);

    for (const args of [
        ['-W', '63'],
        ['-f', 'svg', '-H', '1.5'],
        ['-f', 'png', '-W', '0']
    ]) {
        const result = run(...args, 'ABC');
        assert.equal(result.status, 1);
        assert.equal(result.stdout, '');
    }
});
