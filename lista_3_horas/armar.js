// Une los vuelos del CIO con los pasajeros de FM, los de ahora y los que se recordaban, y escribe LISTA_3_HORAS.html.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { armarLista, leerPosiciones } from './regla.js';
import { ponerSalas, unir } from './memoria.js';
import { HORIZONTE, simultaneidad } from './simultaneidad.js';
import { porMinuto } from './conductores.js';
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
const html = readFileSync(de('pantalla.html'), 'utf8').replace('/*DATOS*/null', () => JSON.stringify(lista).replace(/</g, '\\u003c'));
writeFileSync(de('LISTA_3_HORAS.html'), html);
const n = c => lista.filas.filter(f => f.clase === c).length;
console.log(`Remotas ${n('remota')} | Por definir ${n('por_definir')} | Contacto ${n('contacto')} | Nacionales en 79 y 80 ${n('nacional_79_80')} | Con pasajeros ${lista.filas.filter(f => f.reservados !== null).length}, leídos ahora ${nuevas.length} | Con sala ${lista.filas.filter(f => f.sala).length} | Atrasados ${lista.filas.filter(f => f.viejo).length}`);
