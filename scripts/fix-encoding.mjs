/**
 * Repara mojibake (doble codificación UTF-8/CP1252) en archivos .jsx/.js/.css.
 * Uso: node scripts/fix-encoding.mjs
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

// CP1252: U+0080..U+009F mapean a caracteres especiales.
const CP1252_HIGH = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026,
  0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
  0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019,
  0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153,
  0x9e: 0x017e, 0x9f: 0x0178,
};

function cp1252Encode(str) {
  const bytes = [];
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (cp <= 0xff) bytes.push(cp);
    else {
      const hit = Object.entries(CP1252_HIGH).find(([, v]) => v === cp);
      if (hit) bytes.push(Number(hit[0]));
      else return null; // no codificable: no tocar
    }
  }
  return Buffer.from(bytes);
}

function decodeUtf8(buf) {
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

const MOJIBAKE = /Ã.|Â.|â€/;

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(jsx?|css)$/.test(e.name)) yield p;
  }
}

for await (const file of walk(root)) {
  let text = await readFile(file, 'utf8');
  if (!MOJIBAKE.test(text)) continue;
  let fixed = text;
  for (let i = 0; i < 12 && MOJIBAKE.test(fixed); i++) {
    const bytes = cp1252Encode(fixed);
    if (!bytes) break;
    const decoded = decodeUtf8(bytes);
    if (decoded === fixed) break;
    fixed = decoded;
  }
  if (fixed !== text && !MOJIBAKE.test(fixed)) {
    await writeFile(file, fixed, 'utf8');
    console.log('reparado', path.relative(root, file));
  } else {
    console.log('REVISAR a mano', path.relative(root, file));
  }
}
