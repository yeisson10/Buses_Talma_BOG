// Lee la respuesta de salidas de OPAIN: vuelo, horas y sala. Cuando la sala no está asignada trae solo letras (D, AB).
const HORA = /^\d{4}-\d\d-\d\d \d\d:\d\d/, hora = t => (HORA.test(t ?? '') ? t.slice(0, 16).replace(' ', 'T') : null), min = t => Date.parse(t + 'Z') / 6e4;
export const SALA = /^[A-Z]{1,2}\d{1,2}[A-Z]?$/;

/** Salidas de Avianca. null si la respuesta no se entiende: no es lo mismo que un vuelo sin sala. */
export function leerOpain(d) {
  if (!Array.isArray(d?.flights)) return null;
  const s = d.flights.filter(f => f?.airline?.code === 'AV' && f.adi === 'D' && /^\d{1,4}[A-Z]?$/.test(f.number ?? '') && hora(f.scheduleDate)).map(f => {
    const sala = String(f.gate ?? '').trim().toUpperCase();
    return { vuelo: 'AV' + f.number.replace(/^0+(?=\d)/, ''), horas: [...new Set([hora(f.scheduleDate), hora(f.estimatedDate)].filter(Boolean))], sala: SALA.test(sala) ? sala : '' };
  });
  return s.length ? s : null;
}
/** La salida de OPAIN que corresponde a este vuelo: mismo número y la hora más cercana, hasta 6 horas. */
export function buscar(v, salas) {
  const lejos = s => Math.min(...s.horas.map(h => Math.abs(min(h) - min(v.hora))));
  return salas.filter(s => s.vuelo === v.vuelo && lejos(s) <= 360).sort((a, b) => lejos(a) - lejos(b))[0] ?? null;
}
