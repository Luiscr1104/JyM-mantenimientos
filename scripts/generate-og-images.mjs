// Genera public/og-image*.jpg (vista previa al compartir). Correr si cambia el logo o el texto.
import sharp from 'sharp';

const images = [
    ['public/og-image.jpg', 'Mantenimiento de piscinas', 'La Fortuna y San Carlos'],
    ['public/og-image-en.jpg', 'Pool maintenance', 'La Fortuna &amp; San Carlos, Costa Rica'],
];

const logo = await sharp('src/assets/brand-logo.png').resize({ width: 420 }).png().toBuffer();
const { height } = await sharp(logo).metadata();

for (const [file, title, place] of images) {
    const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
        <rect width="1200" height="630" fill="#ffffff"/>
        <rect y="370" width="1200" height="260" fill="#072242"/>
        <rect y="370" width="1200" height="14" fill="#0fafcb"/>
        <g font-family="DejaVu Sans, Arial, sans-serif" text-anchor="middle">
            <text x="600" y="490" font-size="60" font-weight="700" fill="#ffffff">${title}</text>
            <text x="600" y="560" font-size="38" fill="#bfe4ea">${place}</text>
        </g>
    </svg>`);
    await sharp(background)
        .composite([{ input: logo, left: 390, top: Math.max(0, Math.round((370 - height) / 2)) }])
        .jpeg({ quality: 88 })
        .toFile(file);
}
