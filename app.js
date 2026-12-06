// Optimizador Monadas v2 — solo WebP, una sola pasada por foto
// Uso:
//   npm start                          -> src/  -> webp/  (1200px, calidad 80)
//   npm start -- boda-jorge-karla      -> src/boda-jorge-karla/ -> webp/boda-jorge-karla/
//   npm start -- boda-jorge-karla --small
//     -> además genera *-small.webp de 600px (para galería / carrusel)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ANCHO_GRANDE = 1200;
const ANCHO_SMALL = 600;
const CALIDAD = 80;
const CALIDAD_SMALL = 72;
const EXT_VALIDAS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic', '.heif', '.tif', '.tiff']);
const CONCURRENCIA = 4; // procesa 4 fotos a la vez, no una por una

const args = process.argv.slice(2);
const hacerSmall = args.includes('--small');
// El único argumento es el nombre del evento, ej: boda-jorge-karla
// Si no pasas nada, procesa todo lo que haya directo en src/
const evento = args.find((a) => !a.startsWith('--'));
const srcDir = evento ? path.join(__dirname, 'src', evento) : path.join(__dirname, 'src');
const outDir = evento ? path.join(__dirname, 'webp', evento) : path.join(__dirname, 'webp');

const kb = (bytes) => (bytes / 1024).toFixed(0);

async function procesarUna(file) {
  const entrada = path.join(srcDir, file);
  const base = file.replace(/\.[^.]+$/, '');
  const salida = path.join(outDir, `${base}.webp`);
  const salidaSmall = path.join(outDir, `${base}-small.webp`);

  try {
    const antes = (await fs.stat(entrada)).size;

    // UNA sola lectura: se clona el pipeline para cada salida
    const img = sharp(entrada);

    await img.clone()
      .resize(ANCHO_GRANDE, null, { withoutEnlargement: true })
      .webp({ quality: CALIDAD, effort: 6 })
      .toFile(salida);

    if (hacerSmall) {
      await img.clone()
        .resize(ANCHO_SMALL, null, { withoutEnlargement: true })
        .webp({ quality: CALIDAD_SMALL, effort: 6 })
        .toFile(salidaSmall);
    }

    const despues = (await fs.stat(salida)).size;
    const ahorro = (((antes - despues) / antes) * 100).toFixed(0);
    console.log(`✔ ${file}  ${kb(antes)} KB -> ${kb(despues)} KB  (-${ahorro}%)`);
    return { antes, despues };
  } catch (err) {
    // Un archivo malo ya no tumba todo el lote
    console.error(`✖ ${file}: no se pudo procesar (${err.message})`);
    return { antes: 0, despues: 0, error: true };
  }
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });

  const archivos = (await fs.readdir(srcDir))
    .filter((f) => EXT_VALIDAS.has(path.extname(f).toLowerCase()));

  if (!archivos.length) {
    console.log(`No hay imágenes en ${srcDir}`);
    return;
  }

  console.log(`Procesando ${archivos.length} imágenes: ${srcDir} -> ${outDir}`);
  let totalAntes = 0, totalDespues = 0, errores = 0;

  // En lotes de 4, no de 1 en 1
  for (let i = 0; i < archivos.length; i += CONCURRENCIA) {
    const lote = archivos.slice(i, i + CONCURRENCIA);
    const resultados = await Promise.all(lote.map(procesarUna));
    for (const r of resultados) {
      totalAntes += r.antes; totalDespues += r.despues;
      if (r.error) errores++;
    }
  }

  const ahorroTotal = totalAntes ? (((totalAntes - totalDespues) / totalAntes) * 100).toFixed(0) : 0;
  console.log(`\nListo: ${archivos.length - errores}/${archivos.length} imágenes`);
  console.log(`Total: ${kb(totalAntes)} KB -> ${kb(totalDespues)} KB  (-${ahorroTotal}%)`);
  console.log(`Salidas en: ${outDir}`);
}

main().catch((err) => { console.error('Error:', err); process.exit(1); });
