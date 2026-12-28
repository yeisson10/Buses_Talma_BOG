// Reglas de la lista: qué vuelo usa bus, cuántos pasajeros se cuentan y cuántos buses son.
import { readFileSync } from 'node:fs';
import { esViejo } from './memoria.js';
export const CUPO = 50;
// 79 y 80 con vuelo nacional: en agosto 0 de 120 usaron bus. Si cambia, se deja la lista vacía.
export const SIN_BUS_NACIONAL = ['79', '80'];
// Swing gates: puertas que pueden recibir nacionales e internacionales. Se cambian en parametros.json.
// llegada_nacional: "si" usa bus, "no" usa bus, o "por_definir". Del 28/11 al 22/12, 56 de 105 tuvieron bus en los libros.
export const SWING = JSON.parse(readFileSync(new URL('parametros.json', import.meta.url), 'utf8')).swing_gates;
if (!Array.isArray(SWING?.posiciones) || !['si', 'no', 'por_definir'].includes(SWING.llegada_nacional)) throw Error('parametros.json: revisa swing_gates.');
// Salas de abordaje por bus: 2.924 de 2.929 salidas con bus de octubre y diciembre usaron una de estas.
export const SALAS_BUS = ['D6A', 'D6B', 'D6C', 'D6D', 'D6E', 'D6F', 'A7A', 'A7B', 'A7C', 'A9A', 'A9B', 'C4A', 'C4B', 'C4C', 'C4D', 'C4E', 'C4F'];

// Regreso a posición: el CIO lo trae como llegada de Bogotá a Bogotá, con una G (volvió en tierra) o una A al final del número.
export const esRegreso = v => v.sentido === 'llegada' && v.ciudad === 'BOG';
export const original = vuelo => vuelo.replace(/[A-Z]$/, '');

export function leerPosiciones(csv) {
  const m = new Map();
  for (const l of csv.trim().split(/\r?\n/).slice(1)) { const [pos, , muelle, tipo] = l.split(','); m.set(pos.trim().toUpperCase(), { muelle: muelle.trim(), tipo: tipo.trim() }); }
  return m;
}
/** remota: usa bus | por_definir: sin posición, posición desconocida o regreso a una remota | nacional_79_80 | contacto */
export function clase(v, posiciones, swing = SWING) {
  const p = posiciones.get((v.posicion || '').toUpperCase());
  if (!p) return 'por_definir';
  // En un regreso el CIO no dice si los pasajeros bajan: en diciembre unos bajaron todos en bus y otros siguieron a bordo.
  if (esRegreso(v)) return p.tipo === 'Remota' ? 'por_definir' : 'contacto';
  if (v.sentido === 'llegada' && v.internacional === false && swing.posiciones.includes((v.posicion || '').toUpperCase())) return { si: 'remota', no: 'contacto', por_definir: 'por_definir' }[swing.llegada_nacional];
  // Una llegada que queda en el otro muelle (internacional en el nacional o al revés) usa bus aunque la posición sea de contacto.
  if (v.sentido === 'llegada' && typeof v.internacional === 'boolean' && v.internacional !== (p.muelle === 'Internacional')) return 'remota';
  // Una salida que aborda por una sala de bus lo necesita aunque la posición sea de contacto.
  if (v.sentido === 'salida' && SALAS_BUS.includes(v.sala)) return 'remota';
  if (p.tipo !== 'Remota') return 'contacto';
  return !v.internacional && SIN_BUS_NACIONAL.includes(v.posicion) ? 'nacional_79_80' : 'remota';
}
export const clave = v => `${v.sentido}|${v.vuelo}|${v.hora}`;
/** Si la llegada ya despegó, valen los aceptados; si no, los reservados. Sin dato: null, nunca 0. */
export function pasajerosQueCuentan(v, p) {
  if (!p) return null;
  if (!esRegreso(v) && v.sentido === 'llegada' && ['DEP', 'ON', 'IN', 'ARR'].includes(v.estado) && p.aceptados > 0) return p.aceptados;
  return p.reservados > 0 ? p.reservados : null;
}
export const buses = n => (n == null ? null : Math.ceil(n / CUPO));

export function armarLista({ ahora, cio_leido, vuelos, vuelos_cerca = [] }, fm, posiciones) {
  const por = new Map((fm?.vuelos ?? []).map(x => [clave(x), x]));
  // cerca: recién llegados y hora 3 a 4. Cuentan para los buses a la vez, no salen en la lista de 3 horas.
  const filas = [...vuelos, ...vuelos_cerca.map(v => ({ ...v, cerca: true }))].map(v => {
    const p = por.get(clave(v)), n = pasajerosQueCuentan(v, p);
    const c = clase(v, posiciones), usa = c === 'remota' || c === 'por_definir';
    return { ...v, clase: c, leido: p?.leido ?? null, cerrado: p?.cerrado ?? false, viejo: usa && n !== null && esViejo(v, p, ahora), reservados: p?.reservados ?? null, aceptados: p?.aceptados ?? null, pasajeros: n, buses: buses(n) };
  }).sort((a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0));
  return { ahora, cio_leido, fm_leido: fm?.leido ?? null, filas };
}
