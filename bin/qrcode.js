#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { encode } from '@moonglow/qrcode/core';
import { deflateSync } from 'node:zlib';
import { preparePng } from '#png-encoding';
import { renderPngAsync } from '@moonglow/qrcode/render/png';
import { renderSvg } from '@moonglow/qrcode/render/svg';
import { renderText } from '@moonglow/qrcode/render/text';

function pixelDimension(value, option) {
    if (value === undefined) return undefined;
    const dimension = Number(value);
    if (/[^0-9]/.test(value) || !Number.isSafeInteger(dimension) || dimension < 1) {
        throw new Error(`${option} must be a positive integer in pixels`);
    }
    return dimension;
}

async function readStdin() {
    // The encoder accepts at most 7089 UTF-16 code units, each using at most three UTF-8 bytes.
    const maxBytes = 7089 * 3;
    const chunks = [];
    let length = 0;
    for await (const chunk of process.stdin) {
        length += chunk.length;
        if (length > maxBytes) throw new Error('Payload exceeds QR code capacity');
        chunks.push(chunk);
    }
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks, length));
}

const usage = `Usage: qrcode [options] [data string]
  If no data string is given, read UTF-8 text from standard input until EOF.

  -o, --output <file>      Write output to a file
  -f, --format <format>    text (default), png, or svg
  -W, --width <px>         PNG or SVG width in pixels
  -H, --height <px>        PNG or SVG height in pixels
  -C, --compression-level <0-9>  PNG compression level (0 stores data as-is)
  -t, --transparent       Make zero modules transparent in PNG or SVG
      --zero-color <color>   PNG or SVG color for modules with value 0 (default #fff)
      --one-color <color>    PNG or SVG color for modules with value 1 (default #000)
  -s, --symbology <name>   qr-model2 (default) or rmqr
      --version <size>     1–40 for Model 2 or a size such as R7x43 for rMQR
  -v                       Show text output details on stderr
  -e, --error-correction <level>  L, M, Q, H (rMQR: M or H)
      --zero <string>      Text for a light module
      --one <string>       Text for a dark module
  -i, --invert            Swap zero and one, including the margin
  -N, --no-quiet-zone     Omit the margin
  -h, --help               Show this help
`;

try {
    const { values, positionals, tokens } = parseArgs({
        allowPositionals: true,
        tokens: true,
        options: {
            output: { type: 'string', short: 'o' },
            format: { type: 'string', short: 'f', default: 'text' },
            width: { type: 'string', short: 'W' },
            height: { type: 'string', short: 'H' },
            'compression-level': { type: 'string', short: 'C' },
            transparent: { type: 'boolean', short: 't' },
            'zero-color': { type: 'string' },
            'one-color': { type: 'string' },
            symbology: { type: 'string', short: 's' },
            version: { type: 'string' },
            v: { type: 'boolean' },
            'error-correction': { type: 'string', short: 'e' },
            zero: { type: 'string' },
            one: { type: 'string' },
            invert: { type: 'boolean', short: 'i' },
            'no-quiet-zone': { type: 'boolean', short: 'N' },
            help: { type: 'boolean', short: 'h' }
        }
    });

    if (tokens.some((token) => token.kind === 'option' && token.rawName === '--v')) {
        throw new Error('Unknown option --v. Use -v for text output details.');
    }
    if (values.help) {
        process.stdout.write(usage);
    } else {
        if (positionals.length > 1) throw new Error('Expected at most one data string. Quote strings containing spaces.');
        const { symbology, version, format, zero, one, invert, transparent } = values;
        if (format !== 'text' && format !== 'png' && format !== 'svg') {
            throw new Error('Expected text, png, or svg for --format');
        }
        const isText = format === 'text';
        if (isText && (values.width !== undefined || values.height !== undefined)) {
            throw new Error('--width and --height require PNG or SVG output');
        }
        const width = pixelDimension(values.width, '--width');
        const height = pixelDimension(values.height, '--height');
        const compressionLevel = values['compression-level'];
        if (compressionLevel !== undefined) {
            if (format !== 'png') throw new Error('--compression-level requires PNG output');
            if (compressionLevel.length !== 1 || !/[0-9]/.test(compressionLevel)) {
                throw new Error('--compression-level must be an integer from 0 to 9');
            }
        }
        const zeroColor = values['zero-color'];
        const oneColor = values['one-color'];
        if (isText && (transparent || zeroColor !== undefined || oneColor !== undefined)) {
            throw new Error('--transparent, --zero-color, and --one-color require PNG or SVG output');
        }
        if (!isText && (zero !== undefined || one !== undefined)) {
            throw new Error('--zero and --one require text output');
        }
        const data = positionals[0] ?? (await readStdin());
        const symbol = encode(
            { kind: 'text', value: data },
            {
                symbology,
                version:
                    symbology === 'rmqr' || version === undefined
                        ? version
                        : /^\d+$/.test(version)
                          ? Number(version)
                          : NaN,
                errorCorrection: values['error-correction']
            }
        );
        const includeQuietZone = !values['no-quiet-zone'];
        const imageOptions = { zeroColor, oneColor, transparent, invert, includeQuietZone, width, height };
        let output;
        if (isText) {
            output =
                renderText(symbol, {
                    zero: invert ? (one ?? '@@') : zero,
                    one: invert ? (zero ?? '  ') : one,
                    includeQuietZone
                }) + '\n';
        } else if (format === 'png') {
            if (compressionLevel === undefined) {
                output = await renderPngAsync(symbol, imageOptions);
            } else {
                const { scanlines, finish } = preparePng(symbol, imageOptions);
                const level = Number(compressionLevel);
                output = finish(level === 0 ? undefined : deflateSync(scanlines, { level }));
            }
        } else {
            output = renderSvg(symbol, imageOptions);
        }

        if (values.output === undefined) {
            process.stdout.write(output);
        } else {
            writeFileSync(values.output, output);
        }

        if (isText && values.v) {
            const standard = symbol.symbology === 'rmqr' ? 'ISO/IEC 23941:2022' : 'ISO/IEC 18004:2024';
            const versionLabel = symbol.symbology === 'rmqr' ? 'Symbol size' : 'Version';
            process.stderr.write(
                [
                    `Symbology: ${symbol.symbology}`,
                    `Standard: ${standard}`,
                    `${versionLabel}: ${symbol.version}`,
                    `Error correction: ${symbol.errorCorrection}`,
                    `Width: ${symbol.width} modules`,
                    `Height: ${symbol.height} modules`,
                    `Input bytes (UTF-8): ${Buffer.byteLength(data, 'utf8')}`
                ].join('\n') + '\n'
            );
        }
    }
} catch (error) {
    process.stderr.write(`qrcode: ${error.message}\n`);
    process.exitCode = 1;
}
