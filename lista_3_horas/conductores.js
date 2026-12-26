// Conductores de buses programados. Solo cantidades por turno, nunca nombres.
const HORA = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, min = t => Date.parse(t + 'Z') / 6e4;
/** Lo que entrega TugLog, o null si no llegó como se espera. */
export function leerConductores(d) {
  const bien = Array.isArray(d?.turnos) && Array.isArray(d?.dias) && d.dias.every(x => /^\d{4}-\d\d-\d\d$/.test(x))
    && d.turnos.every(t => HORA.test(t.desde) && HORA.test(t.hasta) && t.desde < t.hasta && Number.isInteger(t.n) && t.n > 0);
  return bien ? { turnos: d.turnos.map(({ desde, hasta, n }) => ({ desde, hasta, n })), dias: d.dias } : null;
}
/** Conductores en turno en cada minuto. null: todavía no ha llegado la programación de ese día. */
export function porMinuto(ahora, c, minutos) {
  if (!c) return null;
  const tramos = c.turnos.map(t => [min(t.desde), min(t.hasta), t.n]);
  return Array.from({ length: minutos }, (_, i) => {
    const m = min(ahora) + i;
    return c.dias.includes(new Date(m * 6e4).toISOString().slice(0, 10)) ? tramos.reduce((s, [a, b, n]) => s + (a <= m && m < b ? n : 0), 0) : null;
  });
}
