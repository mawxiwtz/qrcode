import { qrAlignment } from './tables.js';

function bit(value: number, index: number): number {
    return (value >>> index) & 1;
}

function bch(value: number, polynomial: number, degree: number): number {
    let remainder = value << degree;
    for (let index = 31 - Math.clz32(remainder); index >= degree; index--) {
        if (bit(remainder, index)) remainder ^= polynomial << (index - degree);
    }
    return (value << degree) | remainder;
}

class Matrix {
    readonly modules: Uint8Array;
    readonly reserved: Uint8Array;

    constructor(
        readonly width: number,
        readonly height: number,
    ) {
        this.modules = new Uint8Array(width * height);
        this.reserved = new Uint8Array(width * height);
    }

    fixed(x: number, y: number, value: number): void {
        const index = y * this.width + x;
        this.reserved[index] = 1;
        this.modules[index] = value;
    }

    rings(x: number, y: number, colors: readonly number[]): void {
        const radius = colors.length - 1;
        for (let row = Math.max(0, y - radius); row <= Math.min(this.height - 1, y + radius); row++) {
            for (let column = Math.max(0, x - radius); column <= Math.min(this.width - 1, x + radius); column++) {
                this.fixed(column, row, colors[Math.max(Math.abs(x - column), Math.abs(y - row))]);
            }
        }
    }

    place(codewords: Uint8Array, rectangular: boolean): void {
        let index = 0;
        let upward = true;
        for (let right = this.width - (rectangular ? 2 : 1); right > 0; right -= 2) {
            if (!rectangular && right === 6) right--;
            for (let row = 0; row < this.height; row++) {
                const y = upward ? this.height - 1 - row : row;
                for (let x = right; x >= right - 1; x--) {
                    const position = y * this.width + x;
                    if (this.reserved[position] || index >= codewords.length * 8) continue;
                    this.modules[position] = bit(codewords[index >>> 3], 7 - (index % 8));
                    index++;
                }
            }
            upward = !upward;
        }
        if (index !== codewords.length * 8) throw new Error('Incomplete QR codeword placement');
    }

    mask(predicate: (x: number, y: number) => boolean): void {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const index = y * this.width + x;
                if (!this.reserved[index] && predicate(x, y)) this.modules[index] ^= 1;
            }
        }
    }
}

const masks: readonly ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function qrFormat(matrix: Matrix, level: number, mask: number): void {
    const size = matrix.width;
    const formatLevel = [1, 0, 3, 2][level];
    const format = bch((formatLevel << 3) | mask, 0x537, 10) ^ 0x5412;
    for (let index = 0; index < 15; index++) {
        const value = bit(format, index);
        if (index < 8) {
            matrix.fixed(8, index < 6 ? index : index + 1, value);
            matrix.fixed(size - 1 - index, 8, value);
        } else {
            matrix.fixed(index === 8 ? 7 : 14 - index, 8, value);
            matrix.fixed(8, size - 15 + index, value);
        }
    }
    matrix.fixed(8, size - 8, 1);
}

function linePenalty(line: number[]): number {
    let score = 0;
    let run = 1;
    for (let index = 1; index < line.length; index++) {
        if (line[index] === line[index - 1]) {
            run++;
            if (run >= 5) score += run === 5 ? 3 : 1;
        } else {
            run = 1;
        }
    }

    // A finder-like sequence needs a light module on both sides and
    // at least four light modules on one side, counting the quiet zone.
    const padded = [0, 0, 0, 0, ...line, 0, 0, 0, 0];
    for (let index = 4; index < line.length - 2; index++) {
        if (
            !padded[index] ||
            padded[index + 1] ||
            !padded[index + 2] ||
            !padded[index + 3] ||
            !padded[index + 4] ||
            padded[index + 5] ||
            !padded[index + 6]
        )
            continue;
        const before = padded.slice(index - 4, index).every((value) => value === 0);
        const after = padded.slice(index + 7, index + 11).every((value) => value === 0);
        if ((before && !padded[index + 7]) || (after && !padded[index - 1])) score += 40;
    }
    return score;
}

function penalty(matrix: Matrix): number {
    const { width, modules } = matrix;
    let score = 0;
    let dark = 0;
    for (let y = 0; y < width; y++) {
        const row: number[] = [];
        const column: number[] = [];
        for (let x = 0; x < width; x++) {
            const index = y * width + x;
            const value = modules[index];
            dark += value;
            row.push(value);
            column.push(modules[x * width + y]);
            if (
                x > 0 &&
                y > 0 &&
                value === modules[index - 1] &&
                value === modules[index - width] &&
                value === modules[index - width - 1]
            )
                score += 3;
        }
        score += linePenalty(row) + linePenalty(column);
    }
    return score + 10 * Math.floor(Math.abs(20 * dark - 10 * modules.length) / modules.length);
}

export function qrMatrix(version: number, level: number, codewords: Uint8Array): Uint8Array {
    const size = version * 4 + 17;
    const matrix = new Matrix(size, size);
    for (let index = 0; index < size; index++) {
        matrix.fixed(index, 6, 1 - (index % 2));
        matrix.fixed(6, index, 1 - (index % 2));
    }
    for (const [x, y] of [
        [3, 3],
        [size - 4, 3],
        [3, size - 4],
    ]) {
        matrix.rings(x, y, [1, 1, 0, 1, 0]);
    }
    const centers = qrAlignment[version - 1];
    const last = centers.at(-1);
    for (const x of centers) {
        for (const y of centers) {
            if ((x === 6 && (y === 6 || y === last)) || (x === last && y === 6)) continue;
            matrix.rings(x, y, [1, 0, 1]);
        }
    }
    if (version >= 7) {
        const format = bch(version, 0x1f25, 12);
        for (let index = 0; index < 18; index++) {
            const x = size - 11 + (index % 3);
            const y = Math.floor(index / 3);
            matrix.fixed(x, y, bit(format, index));
            matrix.fixed(y, x, bit(format, index));
        }
    }

    qrFormat(matrix, level, 0);
    matrix.place(codewords, false);
    let best = matrix.modules.slice();
    let lowest = Infinity;
    for (const [index, mask] of masks.entries()) {
        matrix.mask(mask);
        qrFormat(matrix, level, index);
        const score = penalty(matrix);
        if (score < lowest) {
            lowest = score;
            best = matrix.modules.slice();
        }
        matrix.mask(mask);
    }
    return best;
}

const rmqrAlignment: Readonly<Record<number, readonly number[]>> = {
    27: [],
    43: [21],
    59: [19, 39],
    77: [25, 51],
    99: [23, 49, 75],
    139: [27, 55, 83, 111],
};

export function rmqrMatrix(
    width: number,
    height: number,
    versionIndex: number,
    high: boolean,
    codewords: Uint8Array,
): Uint8Array {
    const matrix = new Matrix(width, height);
    for (let x = 0; x < width; x++) {
        matrix.fixed(x, 0, 1 - (x % 2));
        matrix.fixed(x, height - 1, 1 - (x % 2));
    }
    for (const x of [0, ...rmqrAlignment[width], width - 1]) {
        for (let y = 0; y < height; y++) matrix.fixed(x, y, 1 - (y % 2));
        if (x === 0 || x === width - 1) continue;
        matrix.rings(x, 1, [0, 1]);
        matrix.rings(x, height - 2, [0, 1]);
    }
    matrix.rings(3, 3, [1, 1, 0, 1]);
    matrix.rings(width - 3, height - 3, [1, 0, 1]);
    matrix.fixed(0, height - 2, 1);
    matrix.fixed(1, height - 2, 0);
    matrix.fixed(1, height - 1, 1);
    matrix.fixed(width - 2, 0, 1);
    matrix.fixed(width - 2, 1, 0);
    matrix.fixed(width - 1, 1, 1);

    for (let y = 0; y < 7; y++) matrix.fixed(7, y, 0);
    if (height > 7) {
        for (let x = 0; x < 8; x++) matrix.fixed(x, 7, 0);
    }
    const format = bch(versionIndex | (high ? 32 : 0), 0x1f25, 12);
    const left = format ^ 0x1fab2;
    const right = format ^ 0x20a7b;
    for (let index = 0; index < 18; index++) {
        matrix.fixed(8 + Math.floor(index / 5), 1 + (index % 5), bit(left, index));
        const x = width - 8 + (index < 15 ? Math.floor(index / 5) : index - 12);
        const y = height - 6 + (index < 15 ? index % 5 : 0);
        matrix.fixed(x, y, bit(right, index));
    }
    matrix.place(codewords, true);
    matrix.mask(masks[4]);
    return matrix.modules;
}
