# @moonglow/qrcode

[Japanese](README.ja.md)

A TypeScript package for generating QR Code Model 2 ([ISO/IEC 18004:2024](https://www.iso.org/standard/83389.html)) and rMQR ([ISO/IEC 23941:2022](https://www.iso.org/standard/77404.html)). It runs on Node.js and in modern browsers.

The package outputs QR codes as PNG, SVG, or text. You can customize the characters used in text output and invert both image and text output.

## Build and test

The package requires Node.js 22 or later.

```sh
npm install
npm run build
npm test
```

## Usage examples

`npm install @moonglow/qrcode`

### Save a PNG in Node.js

```js
import { writeFile } from 'node:fs/promises';
import { encode } from '@moonglow/qrcode/core';
import { renderPng } from '@moonglow/qrcode/render/png';

const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
await writeFile('qr.png', renderPng(symbol));
```

### Output text in Node.js

```js
import { encode } from '@moonglow/qrcode/core';
import { renderText } from '@moonglow/qrcode/render/text';

const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
console.log(renderText(symbol));
```

### Display an SVG in a browser

After building, serve the following HTML file and the contents of `dist/esm/` over HTTP. Keep the relative paths shown in the example.

```html
<img id="qr-svg" alt="QR code for https://example.com/" />
<script type="module">
    import { encode } from './dist/esm/core.js';
    import { renderSvg } from './dist/esm/render/svg.js';

    const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
    const svg = renderSvg(symbol, { width: 240 });
    document.getElementById('qr-svg').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
</script>
```

### Display a PNG using a CDN

```html
<img id="qr-png" alt="QR code for https://example.com/" />
<script src="https://cdn.jsdelivr.net/npm/@moonglow/qrcode@0.1.2/dist/umd/qrcode.umd.min.js"></script>
<script>
    const symbol = QRCode.encode('https://example.com/', { symbology: 'qr-model2' });
    const png = QRCode.renderPng(symbol);
    const image = document.getElementById('qr-png');
    const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
    image.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
    image.src = url;
</script>
```

## Command line

After building, run the CLI from the package directory.

```sh
npm run --silent qrcode -- "https://example.com/"
npm run --silent qrcode -- -f png -o qr.png < payload.txt
npm run --silent qrcode -- --symbology rmqr --version R13x77 -o qr.txt "https://example.com/"
npm run --silent qrcode -- --help
```

If you omit the text argument, the CLI reads UTF-8 text from standard input until EOF. It preserves whitespace, including trailing newlines.

| Option                             | Applies to  | Description                                                                                                                                            |
| ---------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `-o`, `--output <file>`            | All formats | Write to the specified file or to standard output if omitted. Existing files are overwritten. Text and SVG use UTF-8. PNG is binary.                   |
| `-f`, `--format <format>`          | All formats | Choose `text` (default), `png`, or `svg`. This option determines the format regardless of the output file extension.                                   |
| `-s`, `--symbology <name>`         | All formats | Choose `qr-model2` (default) or `rmqr`.                                                                                                                |
| `--version <size>`                 | All formats | Use `1`–`40` for Model 2 or a size name such as `R13x77` for rMQR.                                                                                     |
| `-e`, `--error-correction <level>` | All formats | Error correction level. The default is `M`. Model 2 supports `L`, `M`, `Q`, and `H`. rMQR supports `M` and `H`.                                        |
| `-i`, `--invert`                   | All formats | Swap light and dark modules, including the quiet zone. For images, colors are applied to the inverted values.                                          |
| `-N`, `--no-quiet-zone`            | All formats | Omit the quiet zone. Image sizing uses the dimensions of the symbol itself.                                                                            |
| `-v`                               | Text        | Write the symbology, standard, version or symbol size, error correction level, width, height, and UTF-8 input byte count in English to standard error. |
| `--zero <string>`                  | Text        | String for light modules. The default is two ASCII spaces.                                                                                             |
| `--one <string>`                   | Text        | String for dark modules. The default is `@@`.                                                                                                          |
| `-W`, `--width <px>`               | PNG and SVG | Image width in pixels.                                                                                                                                 |
| `-H`, `--height <px>`              | PNG and SVG | Image height in pixels.                                                                                                                                |
| `-C`, `--compression-level <0-9>`  | PNG         | Compression is automatic by default. Use `0` for uncompressed output or `1`–`9` to specify a compression level.                                        |
| `-t`, `--transparent`              | PNG and SVG | Make modules with value `0` fully transparent. If you also pass `--zero-color`, specify a fully transparent color.                                     |
| `--zero-color <color>`             | PNG and SVG | Color for modules with value `0`. The default is white.                                                                                                |
| `--one-color <color>`              | PNG and SVG | Color for modules with value `1`. The default is black.                                                                                                |
| `-h`, `--help`                     | All formats | Show help.                                                                                                                                             |

When redirecting standard output, use `--silent` to suppress npm's script banner. If the package is installed locally, you can also run `npx qrcode -- "https://example.com/"`. When invoking the executable directly, put `--` before input that starts with a hyphen.

The bundled Python CLI accepts raw bytes from standard input with `--binary`. Omit the positional text argument.

```sh
python3 -B chatgpt/plugin/skills/generate-qr/scripts/qrcode.py --binary -f png -o qr.png < payload.bin
```

## Encoding options

`encode(input: string | Uint8Array, options: EncodeOptions = {})` selects the input mode from the value type. You can omit `options` to use the defaults.

| Item                     | Defaults and behavior                                                                                                                                                                                                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symbology`              | The default is `qr-model2`. Use `rmqr` to generate a rectangular symbol.                                                                                                                                                                                                                                                    |
| `version`                | Use an integer from `1` to `40` for Model 2 or a standard size name such as `R13x77` (height × width) for rMQR. If omitted, the encoder chooses the smallest Model 2 version or the smallest rMQR area that fits the data. It breaks rMQR area ties by choosing the narrower symbol. An explicitly specified size is fixed. |
| `errorCorrection`        | The default is `M`. Model 2 supports `L`, `M`, `Q`, and `H`. rMQR supports `M` and `H`.                                                                                                                                                                                                                                     |
| Text (`string`)          | Encodes the entire string in numeric, QR alphanumeric, or byte mode. Non-ASCII strings use UTF-8 byte mode with ECI 26.                                                                                                                                                                                                     |
| Raw bytes (`Uint8Array`) | Stores the bytes of the `Uint8Array` as supplied.                                                                                                                                                                                                                                                                           |
| `QrEncodeError`          | `CAPACITY_EXCEEDED` indicates that the data does not fit. `INVALID_INPUT` and `INVALID_OPTIONS` indicate invalid input and invalid options, respectively.                                                                                                                                                                   |
| Supported modes          | Each input uses a single data mode. Kanji mode, automatic mode mixing, FNC1, and Structured Append are outside the supported scope.                                                                                                                                                                                         |

## Module matrix and renderers

`QrSymbol` has the fields `symbology`, `version`, `errorCorrection`, `width`, `height`, `modules`, and `quietZone`. Dimensions are measured in modules. The `modules` field is a row-major `Uint8Array` with the origin at the top left. At index `y * width + x`, `0` is light and `1` is dark. Treat this array as read-only. The `quietZone` field gives the margin on each of the four sides. The matrix contains only the symbol modules.

For `renderText`, `zero` defaults to two ASCII spaces and `one` defaults to `@@`. You can customize either string. Use strings of equal display width to keep the columns aligned. The default for `includeQuietZone` is `true`. The renderer joins rows with LF, preserves trailing spaces, and omits a final newline.

The text, PNG, and SVG renderers share the public `ModuleMatrix` type. To add GS1 Digital Link support, the input type can be extended to build and validate URIs. You can already encode a URI as a regular string.

## PNG and SVG output

```sh
npm run --silent qrcode -- -f png --zero-color '#fff' --one-color '#00000080' -o qr.png "https://example.com/"
npm run --silent qrcode -- -f svg -t --one-color '#2463eb' -o qr.svg "https://example.com/"
```

| API option         | Corresponding CLI option    | Description                                                                                                                                          |
| ------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zeroColor`        | `--zero-color`              | Color for modules with value `0`. The default is white (`#fff`).                                                                                     |
| `oneColor`         | `--one-color`               | Color for modules with value `1`. The default is black (`#000`).                                                                                     |
| `transparent`      | `-t`, `--transparent`       | Make modules with value `0` fully transparent. The default is `false`. If you also specify a color for those modules, use a fully transparent color. |
| `invert`           | `-i`, `--invert`            | Invert module values, including the quiet zone, before applying colors. The default is `false`.                                                      |
| `includeQuietZone` | `-N`, `--no-quiet-zone`     | The default is `true`. Set the API option to `false` or pass the CLI flag to omit the quiet zone.                                                    |
| `width`            | `-W`, `--width`             | Image width in pixels.                                                                                                                               |
| `height`           | `-H`, `--height`            | Image height in pixels.                                                                                                                              |
| `scale`            | —                           | PNG only. Pixels per module, defaulting to `8`. This option is mutually exclusive with `width` and `height`.                                         |
| —                  | `-C`, `--compression-level` | PNG output from the CLI only. Compression is automatic by default. Use `0` for uncompressed output or `1`–`9` to specify a compression level.        |

Accepted color formats are `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, and `transparent`.

| Rendering API                     | Return value          | Behavior                                                                                                                                             |
| --------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderPng(symbol, options)`      | `Uint8Array`          | Returns an uncompressed PNG synchronously.                                                                                                           |
| `renderPngAsync(symbol, options)` | `Promise<Uint8Array>` | Compresses the PNG using the Compression Streams API. Returns an uncompressed PNG if the API is unavailable or compression yields no size reduction. |
| `renderSvg(symbol, options)`      | `string`              | Returns SVG. The `viewBox` uses module units.                                                                                                        |

### Image dimensions

```sh
npm run --silent qrcode -- -f png -W 320 -H 240 -C 9 -o qr.png "https://example.com/"
npm run --silent qrcode -- -f svg -W 240 -N -o qr.svg "https://example.com/"
```

| Setting               | Behavior                                                                                                                          |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Width or height only  | The renderer calculates the other dimension from the aspect ratio and rounds it to the nearest integer.                           |
| Both width and height | The renderer preserves the aspect ratio, centers the symbol, and fills any extra space with the color for modules with value `0`. |
| PNG size limits       | Each side can be at most 4096 pixels, and each module requires at least one pixel.                                                |
