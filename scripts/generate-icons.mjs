/**
 * Genera el mark del logo y los iconos PWA a partir de public/Logo.png.
 * Uso: node scripts/generate-icons.mjs
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const outDir = path.join(publicDir, 'icons');
await mkdir(outDir, { recursive: true });

const logoPath = path.join(publicDir, 'Logo.png');
const logo = sharp(logoPath);
const meta = await logo.metadata();

// El símbolo (infinito) ocupa la parte superior; el wordmark queda abajo.
const cropH = Math.round(meta.height * 0.66);
const cropped = await logo
  .extract({ left: 0, top: 0, width: meta.width, height: cropH })
  .png()
  .toBuffer();
const markBuf = await sharp(cropped)
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

// Mark transparente para uso en la interfaz.
await sharp(markBuf).resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toFile(path.join(publicDir, 'logo-mark.png'));
console.log('generado logo-mark.png');

/** Iconos de app: mark centrado sobre fondo blanco (recto y maskable). */
async function appIcon(file, size, { maskable = false } = {}) {
  const ratio = maskable ? 0.58 : 0.72;
  const inner = Math.round(size * ratio);
  const mark = await sharp(markBuf)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const offset = Math.round((size - inner) / 2);
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([{ input: mark, top: offset, left: offset }])
    .png()
    .toFile(path.join(outDir, file));
  console.log('generado', file);
}

await appIcon('pwa-192.png', 192);
await appIcon('pwa-512.png', 512);
await appIcon('maskable-512.png', 512, { maskable: true });
await appIcon('apple-touch-icon.png', 180);
await appIcon('favicon.png', 64);

// Iconos del manifest: copia rápida de los generados.
console.log('listo');
