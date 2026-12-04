import type { ModuleMatrix } from '../core.js';

export interface ImageRenderOptions {
    /** Target image dimensions in pixels. Omit one to derive it from the layout. */
    readonly width?: number;
    readonly height?: number;
    readonly zeroColor?: string;
    readonly oneColor?: string;
    readonly transparent?: boolean;
    readonly invert?: boolean;
    readonly includeQuietZone?: boolean;
}

export type Color = readonly [red: number, green: number, blue: number, alpha: number];
type ModuleValue = 0 | 1;
export type Run = readonly [start: number, end: number];

function parseColor(input: string): Color {
    if (typeof input !== 'string') throw new TypeError('Image colors must be strings');
    if (input.toLowerCase() === 'transparent') return [0, 0, 0, 0];
    const hex = input.slice(1);
    if (!input.startsWith('#') || ![3, 4, 6, 8].includes(hex.length) || /[^\da-f]/i.test(hex)) {
        throw new TypeError('Expected #RGB, #RGBA, #RRGGBB, #RRGGBBAA, or transparent for an image color');
    }

    const digits = hex.length <= 4 ? [...hex].map((character) => character.repeat(2)).join('') : hex;
    const channel = (index: number) => Number.parseInt(digits.slice(index, index + 2), 16);
    return [channel(0), channel(2), channel(4), digits.length === 8 ? channel(6) : 255];
}

/** Image coordinates include the quiet zone. Each run is a span of square modules. */
export function imageLayout(matrix: ModuleMatrix, options: ImageRenderOptions) {
    const { zeroColor, oneColor = '#000', transparent = false, invert = false, includeQuietZone = true } = options;
    const zero = parseColor(zeroColor ?? (transparent ? 'transparent' : '#fff'));
    if (transparent && zero[3] !== 0) {
        throw new TypeError('Transparency requires a fully transparent zero color');
    }
    const palette = [zero, parseColor(oneColor)] as const;
    const margin = includeQuietZone ? matrix.quietZone : 0;
    const width = matrix.width + 2 * margin;
    const height = matrix.height + 2 * margin;
    const bottom = margin + matrix.height;
    const right = margin + matrix.width;
    const background: ModuleValue = invert ? 1 : 0;

    function* runs(y: number, value: ModuleValue): Generator<Run> {
        if (y < margin || y >= bottom) {
            if (value === background) yield [0, width];
            return;
        }
        const row = (y - margin) * matrix.width;
        let start = -1;
        for (let x = 0; x < width; x++) {
            const module =
                x < margin || x >= right ? background : Number((matrix.modules[row + x - margin] === 1) !== invert);
            if (module === value) {
                if (start < 0) start = x;
            } else if (start >= 0) {
                yield [start, x];
                start = -1;
            }
        }
        if (start >= 0) yield [start, width];
    }

    return { width, height, palette, runs };
}

/** Resolve requested pixel dimensions from the layout, including any quiet zone. */
export function imageSize(
    layout: { width: number; height: number },
    width: number | undefined,
    height: number | undefined,
): { width: number; height: number } | undefined {
    if (width === undefined && height === undefined) return undefined;
    if (
        (width !== undefined && (!Number.isSafeInteger(width) || width < 1)) ||
        (height !== undefined && (!Number.isSafeInteger(height) || height < 1))
    ) {
        throw new RangeError('Image width and height must be positive integers');
    }
    const fittedWidth = width ?? Math.max(1, Math.round(((height ?? 0) * layout.width) / layout.height));
    const fittedHeight = height ?? Math.max(1, Math.round(((width ?? 0) * layout.height) / layout.width));
    if (!Number.isSafeInteger(fittedWidth) || !Number.isSafeInteger(fittedHeight)) {
        throw new RangeError('Calculated image dimensions exceed the safe integer range');
    }
    return { width: fittedWidth, height: fittedHeight };
}
