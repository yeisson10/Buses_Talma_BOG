// Lee FM con los usuarios disponibles al mismo tiempo y reparte los vuelos. Si uno falla, los del otro no se pierden.
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parte, siguiente } from './memoria.js';
const de = r => fileURLToPath(new URL(r, import.meta.url)), leer = r => JSON.parse(readFileSync(de(r), 'utf8'));
const { FM_USUARIO, FM_CLAVE, FM_USUARIO_2, FM_CLAVE_2, ...resto } = process.env;
const claves = [[FM_USUARIO, FM_CLAVE], [FM_USUARIO_2, FM_CLAVE_2]];
const antes = leer('datos/anterior.json').usuarios, { lista, vuelos } = leer('datos/vuelos_fm.json');
const usuarios = claves.map((_, i) => (process.env.REINTENTAR === 'true' ? null : antes[i]) ?? { fallas: 0, detenido: false });
const hay = claves.map(([u, c]) => !!(u && c)), activos = [0, 1].filter(i => hay[i] && !usuarios[i].detenido);
for (const i of [0, 1]) rmSync(de(`datos/pasajeros_${i + 1}.json`), { force: true });
if (!hay.some(Boolean)) { console.log('RESULTADO: faltan los secretos de FM.'); process.exit(1); }
[0, 1].forEach(i => { if (hay[i] && usuarios[i].detenido) console.log(`::warning title=FM::El usuario ${i + 1} de FM está detenido por fallas de ingreso. Revisa su clave y activa la corrida con "Volver a probar los usuarios detenidos".`); });
const turno = Math.floor(Date.parse(lista + 'Z') / 9e5);          // en cada corrida se intercambian la parte
const correr = (i, k) => new Promise(ok => {
  const n = activos.length, mios = n > 1 ? parte(vuelos, (k + turno) % n, n) : vuelos;
  if (!mios.length) return ok({ codigo: 0, entro: null });
  writeFileSync(de(`datos/vuelos_fm_${i + 1}.json`), JSON.stringify({ lista, vuelos: mios }));
  const p = spawn(process.execPath, [de('leer_fm.js')], { stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...resto, FM_USUARIO: claves[i][0], FM_CLAVE: claves[i][1], FM_ENTRADA: de(`datos/vuelos_fm_${i + 1}.json`), FM_SALIDA: de(`datos/pasajeros_${i + 1}.json`) } });
  let entro = false, cola = '';
  p.stdout.setEncoding('utf8').on('data', t => {
    const l = (cola + t).split('\n'); cola = l.pop();
    for (const x of l) { if (x.startsWith('Ingreso a FM: correcto')) entro = true; console.log(x.startsWith('::') ? x : `Lector ${i + 1} | ${x}`); }
  });
  p.on('close', codigo => ok({ codigo, entro }));
});
const r = await Promise.all(activos.map(correr));
activos.forEach((i, k) => { if (r[k].entro !== null) usuarios[i] = siguiente(usuarios[i], r[k]); });
const todos = [0, 1].every(i => !hay[i] || usuarios[i].detenido);
// Si no queda ninguno, se apaga el horario. Al encenderlo a mano se empieza de cero.
writeFileSync(de('datos/estado_fm.json'), JSON.stringify(todos ? usuarios.map(() => ({ fallas: 0, detenido: false })) : usuarios));
if (todos) { console.log('AVISO: ningún usuario de FM pudo entrar. Se apaga el horario.'); if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'rechazado=si\n'); }
process.exit(r.length && r.every(x => x.codigo === 0) ? 0 : 1);
