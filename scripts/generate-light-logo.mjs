// Versión clara del logo para fondos oscuros: el azul marino pasa a blanco,
// la ola turquesa y la transparencia se conservan. Uso: node scripts/generate-light-logo.mjs
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const input = fileURLToPath(new URL('../src/assets/brand-logo.png', import.meta.url));
const output = fileURLToPath(new URL('../src/assets/brand-logo-light.png', import.meta.url));

const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    // Turquesa: mucho más azul/verde que rojo. Marino: oscuro y casi sin verde.
    const isNavy = r < 90 && g < 90 && b < 140 && b - r < 90;
    if (isNavy) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
    }
}

await sharp(data, { raw: info }).png().toFile(output);
console.log('Logo claro generado');
