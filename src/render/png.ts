import type { ModuleMatrix } from '../core.js';
import type { ImageRenderOptions } from './image.js';
import { preparePng } from './png-encoding.js';

export type { ImageRenderOptions } from './image.js';

export interface PngRenderOptions extends ImageRenderOptions {
    /** Pixels per module, including each module of quiet zone. */
    readonly scale?: number;
}

/** Generate a PNG using stored DEFLATE blocks. */
export function renderPng(matrix: ModuleMatrix, options: PngRenderOptions = {}): Uint8Array {
    return preparePng(matrix, options).finish();
}

/** Compress the PNG when the runtime provides the Web Compression Streams API. */
export async function renderPngAsync(matrix: ModuleMatrix, options: PngRenderOptions = {}): Promise<Uint8Array> {
    const { scanlines, finish } = preparePng(matrix, options);
    if (typeof CompressionStream !== 'function') return finish();

    const compressed = new Blob([scanlines]).stream().pipeThrough(new CompressionStream('deflate'));
    const data = await new Response(compressed).arrayBuffer();
    return finish(new Uint8Array(data));
}
