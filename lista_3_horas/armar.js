// Une los vuelos del CIO con los pasajeros de FM, los de ahora y los que se recordaban, y escribe LISTA_3_HORAS.html.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { armarLista, leerPosiciones } from './regla.js';
import { ponerSalas, unir } from './memoria.js';
import { HORIZONTE, simultaneidad } from './simultaneidad.js';
import { porMinuto } from './conductores.js';
import { aCsv, anotar, deCsv, juntar, recientes, tocaGuardar } from './historico.js';
const de = r => new URL(r, import.meta.url), leer = (r, si) => (existsSync(de(r)) ? JSON.parse(readFileSync(de(r), 'utf8')) : si);
const v = leer('datos/vuelos.json'), anterior = leer('datos/anterior.json', { vuelos: [], salas: [], usuarios: [] });
const partes = ['pasajeros_1', 'pasajeros_2'].map(n => leer(`datos/${n}.json`)).filter(Boolean);
const nuevas = partes.flatMap(p => p.vuelos.map(x => ({ leido: p.leido, ...x }))), salas = partes.flatMap(p => p.salas ?? []), opain = leer('datos/salas_opain.json', null);
for (const k of ['vuelos', 'vuelos_cerca']) v[k] = ponerSalas(v[k] ?? [], salas, anterior.salas ?? [], v.ahora, opain);
const vuelos = unir([...v.vuelos, ...v.vuelos_cerca], nuevas, anterior.vuelos, v.ahora);
const lista = armarLista(v, { leido: vuelos.map(x => x.leido).sort().at(-1) ?? null, vuelos }, leerPosiciones(readFileSync(de('datos/posiciones.csv'), 'utf8')));
// Solo lo escribe la lectura de FM: si existe, en esta corrida se intentó leer.
lista.fm_intento = existsSync(de('datos/estado_fm.json')) ? v.ahora : anterior.fm_intento ?? null;
lista.opain_leido = opain?.leido ?? anterior.opain_leido ?? null;
lista.usuarios_fm = leer('datos/estado_fm.json', anterior.usuarios);
lista.sim = simultaneidad(lista);
lista.sim.conductores = porMinuto(lista.ahora, leer('datos/conductores.json', null), HORIZONTE);
// Histórico: un archivo por día. Se junta lo guardado, lo que recuerda la página y lo de esta corrida.
// PREVIA: primera página de una corrida que además lee FM. Sale con el CIO al día y los pasajeros recordados; no toca el histórico.
const DIAS = de('../historico/'), PREVIA = process.env.PREVIA === 'si'; mkdirSync(DIAS, { recursive: true });
const dias = () => readdirSync(DIAS).filter(f => /^\d{4}-\d\d-\d\d\.csv$/.test(f)).map(f => f.slice(0, 10)).sort(), delDia = d => deCsv(readFileSync(new URL(d + '.csv', DIAS), 'utf8'));
const guardadas = dias().slice(-2).flatMap(delDia);
lista.historia = recientes(juntar(guardadas, anterior.historia ?? [], [anotar(lista.ahora, lista.sim)]), lista.ahora);
if (!PREVIA) for (const d of new Set(lista.historia.map(a => a[0].slice(0, 10)))) writeFileSync(new URL(d + '.csv', DIAS), aCsv(juntar(guardadas, lista.historia).filter(a => a[0].startsWith(d))));
lista.dias = [...new Set([...dias(), lista.ahora.slice(0, 10)])];
if (process.env.GITHUB_OUTPUT && !PREVIA) appendFileSync(process.env.GITHUB_OUTPUT, `guardar=${tocaGuardar(lista.historia, guardadas, lista.ahora) ? 'si' : 'no'}\n`);
const html = readFileSync(de('pantalla.html'), 'utf8').replace('/*DATOS*/null', () => JSON.stringify(lista).replace(/</g, '\\u003c'));
writeFileSync(de('LISTA_3_HORAS.html'), html);
const n = c => lista.filas.filter(f => f.clase === c).length;
console.log(`Remotas ${n('remota')} | Por definir ${n('por_definir')} | Contacto ${n('contacto')} | Nacionales en 79 y 80 ${n('nacional_79_80')} | Con pasajeros ${lista.filas.filter(f => f.reservados !== null).length}, leídos ahora ${nuevas.length} | Con sala ${lista.filas.filter(f => f.sala).length} | Atrasados ${lista.filas.filter(f => f.viejo).length}`);
