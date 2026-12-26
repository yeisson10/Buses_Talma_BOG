// Pide a TugLog cuántos conductores de buses hay programados y lo deja en datos/conductores.json. Si no responde, la corrida sigue.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { leerConductores } from './conductores.js';
const de = r => new URL(r, import.meta.url), ARCHIVO = de('datos/conductores.json'), [url, llave, clave] = (process.env.TUGLOG_CONEXION ?? '').trim().split('|');
mkdirSync(de('datos/'), { recursive: true }); rmSync(ARCHIVO, { force: true });
let c = null, error = 'falta la conexión';
for (let i = 0; clave && i < 2 && !c; i++) {
  if (i) await new Promise(r => setTimeout(r, 2000));
  try {
    const r = await fetch(url + '/rest/v1/rpc/fn_conductores_buses', { method: 'POST', headers: { apikey: llave, 'content-type': 'application/json' }, body: JSON.stringify({ p_clave: clave }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) { error = 'respuesta ' + r.status; if (r.status < 500) break; continue; }
    c = leerConductores(await r.json()); if (!c) error = 'la respuesta no llegó como se esperaba';
  } catch (e) { error = e.name; }
}
if (c) writeFileSync(ARCHIVO, JSON.stringify(c, null, 1));
console.log(c ? `Conductores programados: ${c.turnos.reduce((n, t) => n + t.n, 0)} en turnos cercanos.` : `No llegaron los conductores programados (${error}).`);
