export function appendBits(bits: number[], value: number, count: number): void {
    for (let bit = count - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
}

function multiply(left: number, right: number): number {
    let product = 0;
    while (right !== 0) {
        if (right & 1) product ^= left;
        left <<= 1;
        if (left & 0x100) left ^= 0x11d;
        right >>>= 1;
    }
    return product;
}

export function makeCodewords(
    bits: number[],
    terminator: number,
    capacity: number,
    total: number,
    blocks: number,
): Uint8Array {
    appendBits(bits, 0, Math.min(terminator, capacity * 8 - bits.length));
    appendBits(bits, 0, (8 - (bits.length % 8)) % 8);

    const data = new Uint8Array(capacity);
    for (let index = 0; index < bits.length; index++) {
        data[index >>> 3] |= bits[index] << (7 - (index % 8));
    }
    for (let index = bits.length / 8, pad = 0xec; index < capacity; index++) {
        data[index] = pad;
        pad ^= 0xfd;
    }

    const degree = (total - capacity) / blocks;
    // Build the monic generator with roots alpha^0 through alpha^(degree-1).
    let generator = [1];
    for (let index = 0, root = 1; index < degree; index++, root = multiply(root, 2)) {
        const next = new Array<number>(generator.length + 1).fill(0);
        for (let coefficient = 0; coefficient < generator.length; coefficient++) {
            next[coefficient] ^= generator[coefficient];
            next[coefficient + 1] ^= multiply(generator[coefficient], root);
        }
        generator = next;
    }

    const shortLength = Math.floor(capacity / blocks);
    const shortBlocks = blocks - (capacity % blocks);
    const result = new Uint8Array(total);
    let offset = 0;
    for (let block = 0; block < blocks; block++) {
        const length = shortLength + Number(block >= shortBlocks);
        const remainder = new Uint8Array(degree);
        for (let index = 0; index < length; index++) {
            const value = data[offset++];
            const position = index < shortLength ? index * blocks + block : capacity - blocks + block;
            result[position] = value;
            const factor = value ^ remainder[0];
            for (let coefficient = 0; coefficient < degree; coefficient++) {
                remainder[coefficient] =
                    (remainder[coefficient + 1] ?? 0) ^ multiply(generator[coefficient + 1], factor);
            }
        }
        for (let index = 0; index < degree; index++) {
            result[capacity + index * blocks + block] = remainder[index];
        }
    }
    return result;
}
