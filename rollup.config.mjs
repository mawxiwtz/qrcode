import terser from '@rollup/plugin-terser';

export default {
    input: 'dist/esm/umd.js',
    output: {
        file: 'dist/umd/qrcode.umd.min.js',
        format: 'umd',
        name: 'QRCode',
        plugins: [terser()],
    },
};
