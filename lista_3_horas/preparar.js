// De todos los vuelos (datos/vuelos.json) deja en datos/vuelos_fm.json los que hay que leer ahora en FM, primero los más próximos.
// Antes recupera de la página publicada lo que ya se había leído (datos/anterior.json).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { clase, esRegreso, leerPosiciones } from './regla.js';
import { elegir, leerPagina, mirarSala, ponerSalas, tocaFM } from './memoria.js';
const de = r => new URL(r, import.meta.url), P = leerPosiciones(readFileSync(de('datos/posiciones.csv'), 'utf8'));
const lista = JSON.parse(readFileSync(de('datos/vuelos.json'), 'utf8'));
let html = '';
const pagina = process.env.PAGINA;
if (pagina && existsSync(pagina)) html = readFileSync(pagina, 'utf8');
else if (pagina) try { const r = await fetch(`${pagina}?v=${Date.now()}`, { signal: AbortSignal.timeout(20000) }); if (r.ok) html = await r.text(); } catch {}
const anterior = leerPagina(html);
writeFileSync(de('datos/anterior.json'), JSON.stringify(anterior, null, 1) + '\n');
const opain = existsSync(de('datos/salas_opain.json')) ? JSON.parse(readFileSync(de('datos/salas_opain.json'), 'utf8')) : null;
const todos = ponerSalas([...lista.vuelos, ...(lista.vuelos_cerca ?? [])], [], anterior.salas, lista.ahora, opain);
const usaBus = v => ['remota', 'por_definir'].includes(clase(v, P)), usan = todos.filter(usaBus);
const pasar = ({ sentido, vuelo, ciudad, hora, posicion }) => ({ sentido, vuelo, ciudad, hora, posicion });
// Si OPAIN no respondió, al final van las salidas de contacto: solo se mira su sala, y los pasajeros si la sala es de bus.
const salas = (opain ? [] : mirarSala(todos.filter(v => !usaBus(v)), lista.ahora)).map(v => ({ ...pasar(v), solo_sala: true }));
const vuelos = [...elegir(usan.filter(v => !esRegreso(v)), anterior.vuelos, lista.ahora).map(pasar), ...salas];
const leer = process.env.REINTENTAR === 'true' || tocaFM(anterior.fm_intento, lista.ahora);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `leer=${leer ? 'si' : 'no'}\n`);
writeFileSync(de('datos/vuelos_fm.json'), JSON.stringify({ lista: lista.ahora, vuelos }, null, 1) + '\n');
console.log(leer ? 'En esta corrida se lee FM.' : `Solo CIO: FM se leyó a las ${anterior.fm_intento.slice(11)}.`);
console.log(`${vuelos.length - salas.length} vuelos para leer en FM ahora, de ${usan.length}, y ${salas.length} salas por mirar. Recordados de antes: ${anterior.vuelos.length}.`);
