// De todos los vuelos (datos/vuelos.json) deja en datos/vuelos_fm.json solo los que hay que leer en FM.
import { readFileSync, writeFileSync } from 'node:fs';
import { clase, leerPosiciones } from './regla.js';
const de = r => new URL(r, import.meta.url), P = leerPosiciones(readFileSync(de('datos/posiciones.csv'), 'utf8'));
const lista = JSON.parse(readFileSync(de('datos/vuelos.json'), 'utf8'));
const vuelos = [...lista.vuelos, ...(lista.vuelos_cerca ?? [])].filter(v => ['remota', 'por_definir'].includes(clase(v, P)))
  .map(({ sentido, vuelo, ciudad, hora, posicion }) => ({ sentido, vuelo, ciudad, hora, posicion }));
writeFileSync(de('datos/vuelos_fm.json'), JSON.stringify({ lista: lista.ahora, vuelos }, null, 1) + '\n');
console.log(`${vuelos.length} vuelos para leer en FM`);
