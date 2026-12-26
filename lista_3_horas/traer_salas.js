// Pide a OPAIN las salidas y deja sus salas en datos/salas_opain.json. Si OPAIN no responde, la corrida sigue con las salas recordadas o las de FM.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { leerOpain } from './opain.js';
const de = r => new URL(r, import.meta.url), url = process.env.OPAIN_SALIDAS, ARCHIVO = de('datos/salas_opain.json');
mkdirSync(de('datos/'), { recursive: true }); rmSync(ARCHIVO, { force: true });
let salas = null, error = 'falta la dirección';
for (let i = 0; url && i < 2 && !salas; i++) {
  if (i) await new Promise(r => setTimeout(r, 2000));
  try {
    const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) { error = 'respuesta ' + r.status; if (r.status < 500) break; continue; }
    salas = leerOpain(await r.json()); if (!salas) error = 'la respuesta no llegó como se esperaba';
  } catch (e) { error = e.name; }
}
if (salas) writeFileSync(ARCHIVO, JSON.stringify({ leido: JSON.parse(readFileSync(de('datos/vuelos.json'), 'utf8')).ahora, salas }, null, 1));
console.log(salas ? `OPAIN: ${salas.length} salidas de Avianca, ${salas.filter(s => s.sala).length} con sala.` : `OPAIN no respondió (${error}). Se usan las salas recordadas y las de FM.`);
