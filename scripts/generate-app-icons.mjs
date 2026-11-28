// Gera os ícones do app a partir do desenho em SVG (arco + sol, identidade de 21/11/2026).
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const brand = fileURLToPath(new URL('../public/brand/', import.meta.url));
for (const [filename, size, source] of [
  ['app-icon-192.png', 192, 'itinera-mark.svg'],
  ['app-icon-512.png', 512, 'itinera-mark.svg'],
  ['app-icon-maskable-512.png', 512, 'itinera-mark-maskable.svg'],
  ['apple-touch-icon.png', 180, 'itinera-mark-maskable.svg'],
]) {
  await sharp(brand + source, { density: 900 }).resize(size, size).png().toFile(brand + filename);
  console.log(`${filename}: ${size}x${size}`);
}
