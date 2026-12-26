// Cuántos buses están ocupados a la vez, minuto a minuto y por franja. Tiempos aprobados en A1_REGLAS_Y_DATOS.md (base).
export const TIEMPOS = { antes_llegada: 5, trayecto: 20, regreso: 5, antes_salida: 50, llenado: 5 };
export const FRANJA = 30, PASO = 10, HORIZONTE = 240;
// Vuelos que entrega TugLog alrededor de la hora actual, en minutos.
export const VENTANA = { atras: 25, adelante: 240 };
const min = t => Date.parse(t + 'Z') / 6e4, texto = m => new Date(m * 6e4).toISOString().slice(0, 16);

/** Un intervalo [inicio, fin) por bus. En el minuto de fin el bus ya está libre. */
export function ocupaciones(sentido, hora, buses, p = TIEMPOS) {
  return Array.from({ length: buses }, (_, i) => (sentido === 'llegada'
    ? [hora - p.antes_llegada, hora + p.trayecto + p.regreso]
    : [hora - p.antes_salida, hora - p.antes_salida + i * p.llenado + p.trayecto + p.regreso]));
}
const contar = (tramos, m) => tramos.reduce((n, [a, b]) => n + (a <= m && m < b), 0);

export function simultaneidad({ ahora, filas }, p = TIEMPOS) {
  const a0 = min(ahora), fin = a0 + HORIZONTE, inicio = Math.floor(a0 / FRANJA) * FRANJA;
  const vuelos = filas.filter(f => ['remota', 'por_definir'].includes(f.clase))
    .map(f => ({ ...f, tramos: ocupaciones(f.sentido, min(f.hora), f.buses ?? 0, p), espacio: ocupaciones(f.sentido, min(f.hora), 1, p)[0] }));
  const seguros = vuelos.filter(v => v.clase === 'remota').flatMap(v => v.tramos), dudosos = vuelos.filter(v => v.clase === 'por_definir').flatMap(v => v.tramos);
  const curva = Array.from({ length: HORIZONTE }, (_, i) => { const s = contar(seguros, a0 + i); return [s, s + contar(dudosos, a0 + i)]; });
  const maximo = (de, a, k) => { let m = 0; for (let t = Math.max(de, a0); t < Math.min(a, fin); t++) m = Math.max(m, curva[t - a0][k]); return m; };
  // Una salida ocupa buses 50 minutos antes: después de este minuto faltan salidas que todavía no se ven.
  const completo = a0 + Math.min(HORIZONTE, VENTANA.adelante - p.antes_salida);
  // Una llegada ocupa buses hasta 25 minutos después: antes de este minuto pueden faltar las que ya no vienen en la lista.
  const desde = a0 + Math.max(0, p.trayecto + p.regreso - VENTANA.atras);
  const franjas = [];
  // Los pedazos de menos de 10 minutos, al principio o al final, se juntan con la franja vecina.
  const cortes = [a0]; for (let t = inicio + FRANJA; t < fin; t += FRANJA) cortes.push(t); cortes.push(fin);
  if (cortes[1] - cortes[0] < PASO) cortes.splice(1, 1);
  if (cortes.at(-1) - cortes.at(-2) < PASO) cortes.splice(-2, 1);
  for (let k = 0; k < cortes.length - 1; k++) {
    const x = cortes[k], y = cortes[k + 1];
    franjas.push({ desde: texto(x), hasta: texto(y), buses: maximo(x, y, 0), posibles: maximo(x, y, 1), completa: x >= desde && y <= completo,
      sin_dato: vuelos.filter(v => v.buses === null && v.espacio[0] < y && v.espacio[1] > x).map(v => v.vuelo) });
  }
  const columnas = [];
  for (let t = Math.floor(a0 / PASO) * PASO; t < fin; t += PASO) columnas.push({ hora: texto(t), buses: maximo(t, t + PASO, 0), posibles: maximo(t, t + PASO, 1) });
  const c0 = min(columnas[0].hora);
  const renglones = vuelos.map(v => ({ sentido: v.sentido, vuelo: v.vuelo, ciudad: v.ciudad, hora: v.hora, posicion: v.posicion, sala: v.sala || null, pasajeros: v.pasajeros ?? null, leido: v.leido ?? null, viejo: v.viejo ?? false, clase: v.clase, buses: v.buses,
    ocupa: columnas.map((_, i) => contarTramo(v.tramos, Math.max(a0, c0 + i * PASO), Math.min(fin, c0 + (i + 1) * PASO))), espacio: v.espacio }))
    .filter(v => v.ocupa.some(Boolean) || (v.buses === null && v.espacio[0] < fin && v.espacio[1] > a0)).map(({ espacio, ...v }) => v)
    .sort((x, y) => (x.sentido === y.sentido ? (x.hora < y.hora ? -1 : 1) : x.sentido === 'llegada' ? -1 : 1));
  const pico = Math.max(0, ...curva.map(c => c[0])), pico_posible = Math.max(0, ...curva.map(c => c[1]));
  return { curva, franjas, columnas, renglones, pico, pico_hora: pico ? texto(a0 + curva.findIndex(c => c[0] === pico)) : null, pico_posible,
    pico_posible_hora: pico_posible ? texto(a0 + curva.findIndex(c => c[1] === pico_posible)) : null, completo: texto(completo) };
}
/** Buses del vuelo ocupados en algún momento del paso. */
const contarTramo = (tramos, x, y) => tramos.reduce((n, [a, b]) => n + (a < y && b > x), 0);
