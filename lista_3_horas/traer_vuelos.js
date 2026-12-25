// Pide a TugLog los vuelos de las próximas 3 horas y los deja en datos/vuelos.json. Solo lectura.
import { mkdirSync, writeFileSync } from 'node:fs';
const [url, llave, clave] = (process.env.TUGLOG_CONEXION ?? '').trim().split('|');
const fin = t => { console.log('RESULTADO: ' + t); process.exit(1); };
if (!clave) fin('falta el secreto TUGLOG_CONEXION o está incompleto.');
let d, error;
for (let i = 0; i < 3 && d === undefined; i++) {
  if (i) await new Promise(r => setTimeout(r, 3000));
  try {
    const r = await fetch(url + '/rest/v1/rpc/fn_vuelos_buses', { method: 'POST', headers: { apikey: llave, 'content-type': 'application/json' }, body: JSON.stringify({ p_clave: clave }), signal: AbortSignal.timeout(20000) });
    if (r.ok) d = await r.json(); else { error = 'respuesta ' + r.status; if (r.status < 500) break; }
  } catch (e) { error = e.name; }
}
if (d === undefined) fin(`TugLog no respondió (${error}).`);
if (d === null) fin('TugLog no aceptó la clave.');
const HORA = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
if (!HORA.test(d.ahora) || !HORA.test(d.cio_leido) || !Array.isArray(d.vuelos) || !Array.isArray(d.vuelos_cerca) || ![...d.vuelos, ...d.vuelos_cerca].every(v => /^(llegada|salida)$/.test(v.sentido) && /^AV\d+[A-Z]?$/.test(v.vuelo) && /^[A-Z]{3}$/.test(v.ciudad) && HORA.test(v.hora))) fin('los vuelos de TugLog no llegaron como se esperaba.');
mkdirSync(new URL('datos/', import.meta.url), { recursive: true });
writeFileSync(new URL('datos/vuelos.json', import.meta.url), JSON.stringify(d, null, 1));
console.log(`${d.vuelos.length} vuelos en las próximas 3 horas y ${d.vuelos_cerca.length} cercanos. CIO leído ${d.cio_leido.slice(11)}.`);
