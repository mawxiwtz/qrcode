# @moonglow/qrcode

[English](README.md)

QRコード モデル2（[ISO/IEC 18004:2024](https://www.iso.org/standard/83389.html)）とrMQR（[ISO/IEC 23941:2022](https://www.iso.org/standard/77404.html)）を生成するTypeScriptパッケージです。Node.jsとモダンブラウザーで動作します。

QRコードの出力フォーマットはPNG、SVGの他、テキスト出力にも対応しています。テキスト出力は任意のキャラクターを指定可能です。画像やテキストの反転出力も可能です。

## ビルドとテスト

パッケージの実行には Node.js 22 以上が必要です。

```sh
npm install
npm run build
npm test
```

## 使用例

`npm install @moonglow/qrcode`

### Node.js で PNG を保存する

```js
import { writeFile } from 'node:fs/promises';
import { encode } from '@moonglow/qrcode/core';
import { renderPng } from '@moonglow/qrcode/render/png';

const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
await writeFile('qr.png', renderPng(symbol));
```

### Node.js でテキストを出力する

```js
import { encode } from '@moonglow/qrcode/core';
import { renderText } from '@moonglow/qrcode/render/text';

const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
console.log(renderText(symbol));
```

### ブラウザーで SVG を表示する

ビルド後、次の HTML と `dist/esm/` を同じディレクトリに置き、HTTP で配信します。

```html
<img id="qr-svg" alt="https://example.com/ の QR コード" />
<script type="module">
    import { encode } from './dist/esm/core.js';
    import { renderSvg } from './dist/esm/render/svg.js';

    const symbol = encode('https://example.com/', { symbology: 'qr-model2' });
    const svg = renderSvg(symbol, { width: 240 });
    document.getElementById('qr-svg').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
</script>
```

### CDN を使用して PNG を表示する

```html
<img id="qr-png" alt="https://example.com/ の QR コード" />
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

## コマンドライン

テキスト引数を省略すると、標準入力から EOF まで UTF-8 テキストを読み取ります。末尾の改行や空白もそのままエンコードします。

ビルド後、パッケージのディレクトリで実行できます。

```sh
npm run --silent qrcode -- "https://example.com/"
npm run --silent qrcode -- -f png -o qr.png < payload.txt
npm run --silent qrcode -- --symbology rmqr --version R13x77 -o qr.txt "https://example.com/"
npm run --silent qrcode -- --help
```

| オプション                         | 対象     | 説明                                                                                                                            |
| ---------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `-o`, `--output <file>`            | 全形式   | 出力先。省略時は標準出力。ファイルが存在すれば上書きします。テキストと SVG は UTF-8、PNG はバイナリです。                       |
| `-f`, `--format <format>`          | 全形式   | `text`（既定）、`png`、`svg` から選択します。出力先の拡張子にかかわらず、この値で形式が決まります。                             |
| `-s`, `--symbology <name>`         | 全形式   | `qr-model2`（既定）または `rmqr` を指定します。                                                                                 |
| `--version <size>`                 | 全形式   | モデル2は `1`〜`40`、rMQR は `R13x77` などのサイズ名を指定します。                                                              |
| `-e`, `--error-correction <level>` | 全形式   | 誤り訂正レベル。既定は `M`。モデル2は `L`、`M`、`Q`、`H`、rMQR は `M`、`H` に対応します。                                       |
| `-i`, `--invert`                   | 全形式   | 余白を含む明暗を反転します。画像では反転後の値に色を適用します。                                                                |
| `-N`, `--no-quiet-zone`            | 全形式   | 余白を省きます。画像サイズの計算にはシンボル本体の寸法を使います。                                                              |
| `-v`                               | テキスト | 形式、規格、バージョンまたはシンボルサイズ、誤り訂正レベル、幅と高さ、入力の UTF-8 バイト数を英語で標準エラー出力に表示します。 |
| `--zero <string>`                  | テキスト | 明モジュールに使う文字列。既定は半角スペース2つです。                                                                           |
| `--one <string>`                   | テキスト | 暗モジュールに使う文字列。既定は `@@` です。                                                                                    |
| `-W`, `--width <px>`               | PNG・SVG | 画像の幅をピクセル単位で指定します。                                                                                            |
| `-H`, `--height <px>`              | PNG・SVG | 画像の高さをピクセル単位で指定します。                                                                                          |
| `-C`, `--compression-level <0-9>`  | PNG      | 省略時は自動で圧縮します。`0` は非圧縮、`1`〜`9` は圧縮レベルです。                                                             |
| `-t`, `--transparent`              | PNG・SVG | 値が `0` のモジュールを完全透過にします。`--zero-color` を併用する場合は完全透過の色を指定します。                              |
| `--zero-color <color>`             | PNG・SVG | 値が `0` のモジュールの色。既定は白です。                                                                                       |
| `--one-color <color>`              | PNG・SVG | 値が `1` のモジュールの色。既定は黒です。                                                                                       |
| `-h`, `--help`                     | 全形式   | ヘルプを表示します。                                                                                                            |

標準出力をリダイレクトするときは、npm のスクリプト名表示を抑えるために `--silent` を付けます。このパッケージをローカルにインストールした環境では `npx qrcode -- "https://example.com/"` でも実行できます。実行ファイルを直接呼び出す場合、ハイフンで始まるデータの前には `--` を付けてください。

同梱の Python CLI では、`--binary` で標準入力から生バイトを読み取れます。位置引数の文字列は省略します。

```sh
python3 -B chatgpt/plugin/skills/generate-qr/scripts/qrcode.py --binary -f png -o qr.png < payload.bin
```

## 符号化オプション

`encode(input: string | Uint8Array, options: EncodeOptions = {})` は入力値の型から扱いを判定します。`options` を省略すると既定値を使います。

| 項目                     | 既定値・動作                                                                                                                                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `symbology`              | 既定は `qr-model2`。長方形を生成するには `rmqr` を指定します。                                                                                                                                                                                               |
| `version`                | モデル2は `1`〜`40` の整数、rMQR は `R13x77` などの規格上のサイズ名（高さ×幅）を指定します。省略時はデータが収まる最小バージョン（モデル2）または最小面積のサイズ（rMQR）を選びます。rMQR で面積が同じ場合は幅の狭い方を選びます。指定したサイズは固定です。 |
| `errorCorrection`        | 既定は `M`。モデル2は `L`、`M`、`Q`、`H`、rMQR は `M`、`H` に対応します。                                                                                                                                                                                    |
| テキスト（`string`）     | 文字列全体を数字、QR 英数字、バイトのいずれかのモードで格納します。非 ASCII 文字列は ECI 26 を付け、UTF-8 のバイトモードで格納します。                                                                                                                       |
| 生バイト（`Uint8Array`） | `Uint8Array` のバイト列をそのまま格納します。                                                                                                                                                                                                                |
| `QrEncodeError`          | データが収まらない場合は `CAPACITY_EXCEEDED`、不正な入力は `INVALID_INPUT`、不正なオプションは `INVALID_OPTIONS` です。                                                                                                                                      |
| モードの範囲             | 入力ごとに一つのデータモードを使います。漢字モード、自動混在、FNC1、構造的連接は対象外です。                                                                                                                                                                 |

## モジュール行列と表示部

`QrSymbol` の項目は `symbology`、`version`、`errorCorrection`、`width`、`height`、`modules`、`quietZone` です。寸法の単位はモジュールです。`modules` は左上を原点とする行優先の `Uint8Array` で、位置 `y * width + x` の `0` は明、`1` は暗です。配列は読み取り専用として扱います。`quietZone` は四辺それぞれの余白で、行列には含まれません。

`renderText` の既定は `zero` が半角スペース二つ、`one` が `@@` です。どちらもオプションで指定できます。列を揃えるには表示幅の等しい文字列を使用してください。`includeQuietZone` の既定は `true` です。各行をLFでつなぎ、行末の空白を保持し、末尾改行は付けません。

公開型 `ModuleMatrix` はテキスト・PNG・SVG の各表示部で共用します。GS1 Digital Link対応を追加する際は入力の型を拡張してURIを組み立て、検証できます。現時点でもURIを通常の文字列として格納できます。

## PNG・SVG 出力

```sh
npm run --silent qrcode -- -f png --zero-color '#fff' --one-color '#00000080' -o qr.png "https://example.com/"
npm run --silent qrcode -- -f svg -t --one-color '#2463eb' -o qr.svg "https://example.com/"
```

| API オプション     | 対応する CLI オプション     | 説明                                                                                                |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `zeroColor`        | `--zero-color`              | 値が `0` のモジュールの色。既定は白（`#fff`）です。                                                 |
| `oneColor`         | `--one-color`               | 値が `1` のモジュールの色。既定は黒（`#000`）です。                                                 |
| `transparent`      | `-t`, `--transparent`       | 値が `0` のモジュールを完全透過にします。既定は `false`。色も指定する場合は完全透過の色を使います。 |
| `invert`           | `-i`, `--invert`            | 余白を含むモジュール値を色の適用前に反転します。既定は `false` です。                               |
| `includeQuietZone` | `-N`, `--no-quiet-zone`     | 既定は `true`。API で `false` を指定するか、CLI でフラグを付けると余白を省きます。                  |
| `width`            | `-W`, `--width`             | 画像の幅をピクセル単位で指定します。                                                                |
| `height`           | `-H`, `--height`            | 画像の高さをピクセル単位で指定します。                                                              |
| `scale`            | —                           | PNG 専用。1モジュールあたりのピクセル数で、既定は `8` です。`width` や `height` と併用できません。  |
| —                  | `-C`, `--compression-level` | CLI の PNG 専用。省略時は自動で圧縮します。`0` は非圧縮、`1`〜`9` は圧縮レベルです。                |

色は `#RGB`、`#RGBA`、`#RRGGBB`、`#RRGGBBAA`、`transparent` から指定できます。

| 描画 API                          | 戻り値                | 動作                                                                                                                   |
| --------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `renderPng(symbol, options)`      | `Uint8Array`          | 非圧縮の PNG を同期的に返します。                                                                                      |
| `renderPngAsync(symbol, options)` | `Promise<Uint8Array>` | Compression Streams API で PNG を圧縮します。API が使えない場合や圧縮で小さくならない場合は、非圧縮の PNG を返します。 |
| `renderSvg(symbol, options)`      | `string`              | SVG を返します。`viewBox` の単位はモジュールです。                                                                     |

### 画像サイズ

```sh
npm run --silent qrcode -- -f png -W 320 -H 240 -C 9 -o qr.png "https://example.com/"
npm run --silent qrcode -- -f svg -W 240 -N -o qr.svg "https://example.com/"
```

| 指定               | 動作                                                                            |
| ------------------ | ------------------------------------------------------------------------------- |
| 幅または高さの片方 | 縦横比からもう片方を計算し、最も近い整数に丸めます。                            |
| 幅と高さの両方     | 縦横比を保って中央に配置し、空いた部分には値が `0` のモジュールの色を使います。 |
| PNG のサイズ上限   | 各辺は最大4096ピクセルで、1モジュールにつき最低1ピクセルが必要です。            |
