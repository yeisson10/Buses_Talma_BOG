// De todos los vuelos (datos/vuelos.json) deja en datos/vuelos_fm.json los que hay que leer ahora en FM, primero los más próximos.
// Antes recupera de la página publicada lo que ya se había leído (datos/anterior.json).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { clase, leerPosiciones } from './regla.js';
import { elegir, leerPagina } from './memoria.js';
const de = r => new URL(r, import.meta.url), P = leerPosiciones(readFileSync(de('datos/posiciones.csv'), 'utf8'));
const lista = JSON.parse(readFileSync(de('datos/vuelos.json'), 'utf8'));
let html = '';
const pagina = process.env.PAGINA;
if (pagina && existsSync(pagina)) html = readFileSync(pagina, 'utf8');
else if (pagina) try { const r = await fetch(`${pagina}?v=${Date.now()}`, { signal: AbortSignal.timeout(20000) }); if (r.ok) html = await r.text(); } catch {}
const anterior = leerPagina(html);
writeFileSync(de('datos/anterior.json'), JSON.stringify(anterior, null, 1) + '\n');
const usan = [...lista.vuelos, ...(lista.vuelos_cerca ?? [])].filter(v => ['remota', 'por_definir'].includes(clase(v, P)));
const vuelos = elegir(usan, anterior.vuelos, lista.ahora).map(({ sentido, vuelo, ciudad, hora, posicion }) => ({ sentido, vuelo, ciudad, hora, posicion }));
writeFileSync(de('datos/vuelos_fm.json'), JSON.stringify({ lista: lista.ahora, vuelos }, null, 1) + '\n');
console.log(`${vuelos.length} vuelos para leer en FM ahora, de ${usan.length}. Recordados de antes: ${anterior.vuelos.length}.`);
