import type { ModuleMatrix } from '../core.js';

export interface TextRenderOptions {
    readonly zero?: string;
    readonly one?: string;
    readonly includeQuietZone?: boolean;
}

export function renderText(symbol: ModuleMatrix, options: TextRenderOptions = {}): string {
    const { zero = '  ', one = '@@', includeQuietZone = true } = options;
    if (typeof zero !== 'string' || typeof one !== 'string' || /[\r\n]/.test(zero + one)) {
        throw new TypeError('Text module representations must be strings without line breaks');
    }
    const { width, height, modules } = symbol;
    const margin = includeQuietZone ? symbol.quietZone : 0;
    const side = zero.repeat(margin);
    const blank = zero.repeat(width + 2 * margin);
    const lines = new Array<string>(height + 2 * margin).fill(blank);
    for (let y = 0; y < height; y++) {
        let row = side;
        for (let x = 0; x < width; x++) row += modules[y * width + x] === 1 ? one : zero;
        lines[y + margin] = row + side;
    }
    return lines.join('\n');
}
