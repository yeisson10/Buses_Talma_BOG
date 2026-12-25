// Une los vuelos del CIO (datos/vuelos.json) con los pasajeros de FM (datos/pasajeros.json) y escribe LISTA_3_HORAS.html.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { armarLista, leerPosiciones } from './regla.js';
import { simultaneidad } from './simultaneidad.js';
const de = r => new URL(r, import.meta.url), leer = r => JSON.parse(readFileSync(de(r), 'utf8'));
const lista = armarLista(leer('datos/vuelos.json'), existsSync(de('datos/pasajeros.json')) ? leer('datos/pasajeros.json') : null, leerPosiciones(readFileSync(de('datos/posiciones.csv'), 'utf8')));
lista.sim = simultaneidad(lista);
const html = readFileSync(de('pantalla.html'), 'utf8').replace('/*DATOS*/null', () => JSON.stringify(lista).replace(/</g, '\\u003c'));
writeFileSync(de('LISTA_3_HORAS.html'), html);
const n = c => lista.filas.filter(f => f.clase === c).length;
console.log(`Remotas ${n('remota')} | Por definir ${n('por_definir')} | Contacto ${n('contacto')} | Nacionales en 79 y 80 ${n('nacional_79_80')} | Con pasajeros ${lista.filas.filter(f => f.reservados !== null).length}`);
