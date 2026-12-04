import type { ModuleMatrix } from '../core.js';
import { imageLayout, imageSize, type Color, type ImageRenderOptions } from './image.js';

export type { ImageRenderOptions } from './image.js';

interface Rectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}

function paint([red, green, blue, alpha]: Color): string {
    const rgb = [red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('');
    const hex = rgb[0] === rgb[1] && rgb[2] === rgb[3] && rgb[4] === rgb[5] ? rgb[0] + rgb[2] + rgb[4] : rgb;
    const fill = rgb === '000000' ? '' : ` fill="#${hex}"`;
    const opacity = alpha === 255 ? '' : ` fill-opacity="${(alpha / 255).toFixed(4).replace(/0+$/, '').slice(1)}"`;
    return fill + opacity;
}

function pathData(rectangles: readonly Rectangle[]): string {
    let previousX = 0;
    let previousY = 0;
    const commands: string[] = [];
    for (const { x, y, width, height } of rectangles) {
        const absolute = `M${x} ${y}`;
        const dx = x - previousX;
        const dy = y - previousY;
        const relative = `m${dx}${dy >= 0 ? ' ' : ''}${dy}`;
        const move = commands.length && relative.length < absolute.length ? relative : absolute;
        const returnX = String(x).length < String(-width).length ? `H${x}` : `h${-width}`;
        commands.push(`${move}h${width}v${height}${returnX}z`);
        previousX = x;
        previousY = y;
    }
    return commands.join('');
}

function region(layout: ReturnType<typeof imageLayout>, value: 0 | 1): string {
    const color = layout.palette[value];
    if (color[3] === 0) return '';
    const rows: Rectangle[] = [];
    const rectangles: Rectangle[] = [];
    let previous = new Map<number, Rectangle>();
    for (let y = 0; y < layout.height; y++) {
        const current = new Map<number, Rectangle>();
        for (const [x, end] of layout.runs(y, value)) {
            const width = end - x;
            rows.push({ x, y, width, height: 1 });
            const existing = previous.get(x);
            if (existing?.width === width) {
                existing.height++;
                current.set(x, existing);
            } else {
                const rectangle = { x, y, width, height: 1 };
                rectangles.push(rectangle);
                current.set(x, rectangle);
            }
        }
        previous = current;
    }
    if (rows.length === 0) return '';
    const rowPath = pathData(rows);
    const mergedPath = pathData(rectangles);
    // Both candidates are ASCII, so string length equals UTF-8 byte length.
    const shortest = mergedPath.length <= rowPath.length ? mergedPath : rowPath;
    return `<path${paint(color)} d="${shortest}"/>`;
}

export function renderSvg(matrix: ModuleMatrix, options: ImageRenderOptions = {}): string {
    const layout = imageLayout(matrix, options);
    const { width, height, palette } = layout;
    const zero = region(layout, 0);
    const one = region(layout, 1);
    let content = zero + one;

    // A full background may underlie an opaque foreground without changing its color.
    for (const value of [0, 1] as const) {
        const color = palette[value];
        if (color[3] === 0 || palette[1 - value][3] !== 255) continue;
        const background = `<path${paint(color)} d="M0 0h${width}v${height}H0z"/>`;
        const candidate = background + (value === 0 ? one : zero);
        if (candidate.length < content.length) content = candidate;
    }
    const size = imageSize(layout, options.width, options.height);
    const xmlns = '<svg xmlns="http://www.w3.org/2000/svg"';
    if (!size) {
        return `${xmlns} viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${content}</svg>`;
    }

    const fit = Math.min(size.width / width, size.height / height);
    // Express the canvas in module units so the existing paths scale uniformly.
    const viewWidth = Math.max(width, size.width / fit);
    const viewHeight = Math.max(height, size.height / fit);
    const left = (width - viewWidth) / 2;
    const top = (height - viewHeight) / 2;
    const number = (value: number) => String(Number(value.toFixed(10)));

    if (palette[0][3] !== 0 && (left < -1e-10 || top < -1e-10)) {
        // The even-odd hole keeps semi-transparent symbol colors isolated from the padding.
        const outer = `M${number(left)} ${number(top)}h${number(viewWidth)}v${number(viewHeight)}H${number(left)}z`;
        const inner = `M0 0h${width}v${height}H0z`;
        content = `<path${paint(palette[0])} fill-rule="evenodd" d="${outer}${inner}"/>` + content;
    }
    const viewBox = [left, top, viewWidth, viewHeight].map(number).join(' ');
    return `${xmlns} width="${size.width}" height="${size.height}" viewBox="${viewBox}" shape-rendering="crispEdges">${content}</svg>`;
}
