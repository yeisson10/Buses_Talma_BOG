// Lo que pasó cada día: una anotación por corrida con los buses ocupados y los conductores disponibles. Solo cantidades.
// Anotación: [hora, buses confirmados, si todos usan bus, conductores o null]
const min = t => Date.parse(t + 'Z') / 6e4, HORA = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, cuenta = n => Number.isInteger(n) && n >= 0 && n < 1000;
export const TITULO = 'hora,buses_confirmados,si_todos_usan_bus,conductores', RATO = 5, RECUERDA = 26 * 60, GUARDA = 55;
const valida = a => Array.isArray(a) && a.length === 4 && HORA.test(a[0]) && cuenta(a[1]) && cuenta(a[2]) && a[1] <= a[2] && (a[3] === null || cuenta(a[3]));
/** Las anotaciones que trae la página publicada. */
export const limpiar = x => (Array.isArray(x) ? x.filter(valida) : []);
/** La de esta corrida: el máximo de buses y el mínimo de conductores hasta la siguiente, 5 minutos después. */
export function anotar(ahora, { curva, conductores }) {
  const c = curva.slice(0, RATO), d = conductores?.slice(0, RATO) ?? [null];
  return [ahora, Math.max(...c.map(x => x[0])), Math.max(...c.map(x => x[1])), d.includes(null) ? null : Math.min(...d)];
}
/** Junta anotaciones sin repetir la hora; si se repite, vale la última. */
export const juntar = (...listas) => [...new Map(listas.flat().map(a => [a[0], a])).values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
export const recientes = (anotaciones, ahora) => anotaciones.filter(a => min(a[0]) > min(ahora) - RECUERDA && a[0] <= ahora);
export const aCsv = anotaciones => [TITULO, ...anotaciones.map(a => a.map(x => x ?? '').join(','))].join('\n') + '\n';
export const deCsv = texto => limpiar(texto.trim().split(/\r?\n/).slice(1).map(l => { const [h, ...n] = l.split(','); return [h, ...n.map(x => (x === '' ? null : Number(x)))]; }));
/** Se guarda una vez por hora: cuando la anotación sin guardar más antigua ya tiene 55 minutos. */
export function tocaGuardar(anotaciones, guardadas, ahora) {
  const ya = new Set(guardadas.map(a => a[0])), falta = anotaciones.find(a => !ya.has(a[0]));
  return !!falta && min(ahora) - min(falta[0]) >= GUARDA;
}
