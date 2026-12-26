// Lo que la página recuerda entre corridas: los pasajeros ya leídos y el estado de cada usuario de FM.
// La memoria es la propia página publicada: solo tiene vuelos y cantidades.
import { clave, esRegreso, original } from './regla.js';
import { buscar } from './opain.js';
import { limpiar } from './historico.js';
const min = t => Date.parse(t + 'Z') / 6e4;
export const MEMORIA = { vence: 240, cambio_hora: 360, urgente: 60, repetir_lejano: 40, viejo_urgente: 35, viejo_lejano: 75, fallas: 3, mirar_sala: 110, cada_fm: 13 };
export const EN_VUELO = ['DEP', 'ON', 'IN', 'ARR'];
const HORA = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, entero = n => Number.isInteger(n) && n >= 0 && n < 1000;

/** Saca de la página publicada lo que se había leído. Si no se entiende, no hay memoria. */
export function leerPagina(html) {
  const vacia = { vuelos: [], salas: [], usuarios: [], fm_intento: null, opain_leido: null, historia: [] };
  try {
    const d = JSON.parse(html.match(/^const D = (\{.*\});?\s*$/m)[1]);
    return {
      vuelos: d.filas.filter(f => entero(f.reservados) && entero(f.aceptados) && HORA.test(f.leido ?? d.fm_leido ?? ''))
        .map(f => ({ sentido: f.sentido, vuelo: f.vuelo, hora: f.hora, reservados: f.reservados, aceptados: f.aceptados, leido: f.leido ?? d.fm_leido, cerrado: f.cerrado === true })),
      salas: d.filas.filter(f => /^[A-Z0-9]{1,5}$/.test(f.sala ?? '') && HORA.test(f.sala_leida ?? '')).map(f => ({ sentido: f.sentido, vuelo: f.vuelo, hora: f.hora, sala: f.sala, leido: f.sala_leida, ...(f.sala_de === 'OPAIN' ? { de: 'OPAIN' } : {}) })),
      usuarios: (Array.isArray(d.usuarios_fm) ? d.usuarios_fm : []).map(u => ({ fallas: entero(u.fallas) ? u.fallas : 0, detenido: u.detenido === true })),
      fm_intento: HORA.test(d.fm_intento ?? '') ? d.fm_intento : null,
      opain_leido: HORA.test(d.opain_leido ?? '') ? d.opain_leido : null,
      historia: limpiar(d.historia),
    };
  } catch { return vacia; }
}
/** La lectura anterior del mismo vuelo, aunque el CIO le haya cambiado la hora. */
export function recordado(v, vuelos, ahora) {
  return vuelos.filter(p => p.sentido === v.sentido && p.vuelo === v.vuelo && Math.abs(min(p.hora) - min(v.hora)) <= MEMORIA.cambio_hora && min(ahora) - min(p.leido) <= MEMORIA.vence)
    .sort((a, b) => (a.leido < b.leido ? 1 : -1))[0] ?? null;
}
/** Minuto en que el vuelo empieza a ocupar buses. */
export const necesita = v => min(v.hora) - (v.sentido === 'llegada' ? 5 : 50);
/** Qué leer ahora, primero lo más próximo. Lo lejano se repite cada 40 minutos; lo que ya despegó con aceptados no se repite. */
export function elegir(vuelos, anteriores, ahora) {
  return vuelos.filter(v => {
    const p = recordado(v, anteriores, ahora);
    return !p || (!p.cerrado && (necesita(v) - min(ahora) <= MEMORIA.urgente || min(ahora) - min(p.leido) >= MEMORIA.repetir_lejano));
  }).sort((a, b) => necesita(a) - necesita(b));
}
/** La página se actualiza cada 5 minutos con el CIO; FM se lee cada 15, porque una lectura tarda varios minutos. */
export const tocaFM = (intento, ahora) => !intento || min(ahora) < min(intento) || min(ahora) - min(intento) >= MEMORIA.cada_fm;
/** Pone a cada salida su sala. Manda OPAIN; si no respondió, la última suya que se recuerde, y si no hay, la de FM. '' = todavía sin asignar. */
export function ponerSalas(vuelos, nuevas, anteriores, ahora, opain = null) {
  const por = new Map(nuevas.map(x => [clave(x), x]));
  return vuelos.map(v => {
    if (v.sentido !== 'salida') return v;
    const o = opain && buscar(v, opain.salas);
    if (o) return { ...v, sala: o.sala, sala_leida: opain.leido, sala_de: 'OPAIN' };
    const r = recordado(v, anteriores, ahora), s = r?.de === 'OPAIN' ? r : por.get(clave(v)) ?? r;
    return s ? { ...v, sala: s.sala, sala_leida: s.leido, ...(s.de ? { sala_de: s.de } : {}) } : v;
  });
}
/** Salidas que no usan bus por su posición y salen pronto: hay que mirar en FM si abordan por una sala de bus. Solo si OPAIN no respondió. La sala ya vista se repite cada 40 minutos. */
export function mirarSala(vuelos, ahora) {
  return vuelos.filter(v => v.sentido === 'salida' && min(v.hora) - min(ahora) <= MEMORIA.mirar_sala && (!v.sala || v.sala_de !== 'OPAIN' && min(ahora) - min(v.sala_leida) >= MEMORIA.repetir_lejano))
    .sort((a, b) => necesita(a) - necesita(b));
}
/** Una lectura por vuelo: la nueva si la hay; si no, la que se recordaba, con su hora. */
export function unir(vuelos, nuevas, anteriores, ahora) {
  const por = new Map(nuevas.map(x => [clave(x), x]));
  return vuelos.flatMap(v => {
    if (esRegreso(v)) {   // FM no lo conoce con ese número: valen los pasajeros de la salida original
      const o = recordado({ sentido: 'salida', vuelo: original(v.vuelo), hora: v.hora }, [...nuevas, ...anteriores], ahora) ?? recordado(v, anteriores, ahora);
      return o ? [{ ...o, sentido: v.sentido, vuelo: v.vuelo, hora: v.hora, cerrado: true }] : [];
    }
    const n = por.get(clave(v));
    if (n) return [{ ...n, cerrado: v.sentido === 'llegada' && EN_VUELO.includes(v.estado) && n.aceptados > 0 }];
    const p = recordado(v, anteriores, ahora);
    return p ? [{ ...p, hora: v.hora }] : [];
  });
}
/** ¿Se debió leer de nuevo y no se pudo? */
export function esViejo(v, p, ahora) {
  if (!p?.leido || p.cerrado) return false;
  return min(ahora) - min(p.leido) > (necesita(v) - min(ahora) <= MEMORIA.urgente ? MEMORIA.viejo_urgente : MEMORIA.viejo_lejano);
}
/** Estado del usuario después de su lectura. entro: pasó el ingreso. codigo 2: FM lo rechazó con mensaje; 3: no abrió y no dijo por qué. */
export function siguiente(u, { codigo, entro }) {
  if (entro) return { fallas: 0, detenido: false };
  if (codigo === 2) return { fallas: u.fallas + 1, detenido: true };
  if (codigo === 3) return { fallas: u.fallas + 1, detenido: u.fallas + 1 >= MEMORIA.fallas };
  return u;
}
/** Reparte por ruta, para que dos usuarios no busquen lo mismo. */
export function parte(vuelos, i, n) {
  const rutas = [...new Set(vuelos.map(v => v.sentido + v.ciudad))];
  return vuelos.filter(v => rutas.indexOf(v.sentido + v.ciudad) % n === i);
}
