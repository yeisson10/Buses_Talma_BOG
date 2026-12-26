// Lee en FM los pasajeros de los vuelos de datos/vuelos_fm.json: los que usan bus o no tienen posición todavía.
// De cada salida toma también la sala; las marcadas solo_sala leen pasajeros solo si la sala es de bus.
// SOLO CONSULTA. Un solo ingreso; se repite una vez si FM cerró la sesión al recargar. No muestra la clave, el usuario ni nombres de personas.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SALAS_BUS } from './regla.js';

const AQUI = new URL('.', import.meta.url);
const cfg = { url: process.env.FM_URL_LOCAL || 'https://afmgui.si.amadeus.net/1ASIHDFAV/fm/home/RampMobile', aerolinea: 'AV', base: 'BOG', max_minutos: 10 };
const ENTRADA = process.env.FM_ENTRADA || new URL('datos/vuelos_fm.json', AQUI);
const SALIDA = process.env.FM_SALIDA || new URL('datos/pasajeros.json', AQUI);
const pedidos = JSON.parse(readFileSync(ENTRADA, 'utf8')).vuelos;
const clave = v => `${v.sentido}|${v.vuelo}|${v.hora}`;
if (!pedidos.length) { console.log('RESULTADO: ningún vuelo para leer en FM en las próximas 3 horas.'); process.exit(0); }
// Horas como número de minutos; todas son hora local escrita, sin zona.
const minutos = t => Date.parse(t + 'Z') / 6e4;
const fechaFM = min => { const f = new Date(min * 6e4); return `${String(f.getUTCDate()).padStart(2, '0')}-${MES[f.getUTCMonth()]}-${f.getUTCFullYear()}`; };
const numero = t => t.replace(/^([A-Z0-9]{2})0*/, '$1');
// ¿La salida que muestra FM es la de este vuelo y no la del día siguiente o anterior?
function esEse(v, f) {
  if (numero(f.vuelo) !== numero(v.vuelo)) return false;
  const [d, m, a] = f.fecha.split('-'), sale = Date.UTC(+a, MES.indexOf(m), +d, +f.salida.slice(0, 2), +f.salida.slice(3)) / 6e4, dif = minutos(v.hora) - sale;
  return v.sentido === 'salida' ? dif > -120 && dif < 720 : dif > 15 && dif < 960;
}
const HOST_INGRESO = 'www.accounts.amadeus.com';
const LOCAL = cfg.url.startsWith('file:');
const { FM_USUARIO, FM_CLAVE, FM_ORGANIZACION, FM_OFICINA } = process.env;
const faltan = Object.entries({ FM_USUARIO, FM_CLAVE, FM_ORGANIZACION }).filter(([, v]) => !v).map(([k]) => k);
if (faltan.length) { console.log('RESULTADO: faltan los secretos ' + faltan.join(', ')); process.exit(1); }
const espera = ms => new Promise(r => setTimeout(r, ms));
const MES = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

const NAV = ['/usr/bin/google-chrome', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!NAV) { console.log('RESULTADO: no hay navegador en el servidor.'); process.exit(1); }
const perfil = mkdtempSync(join(tmpdir(), 'lector-fm-'));
// El navegador no recibe los secretos en su entorno.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('FM_')));
const edge = spawn(NAV, ['--remote-debugging-pipe', `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check',
  '--headless=new', '--window-size=1500,900', 'about:blank'], { env, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let n = 0, resto = '', sesion; const pend = new Map();
edge.stdio[4].setEncoding('utf8').on('data', t => {
  const p = (resto + t).split('\0'); resto = p.pop();
  for (const x of p) { const m = JSON.parse(x), q = pend.get(m.id); if (q) { pend.delete(m.id); m.error ? q[1](new Error(m.error.message)) : q[0](m.result); } }
});
edge.stdio[3].on('error', () => {});
edge.on('exit', () => { for (const q of pend.values()) q[1](new Error('Se cerró la ventana de FM.')); pend.clear(); });
const cdp = (method, params = {}, s = sesion) => new Promise((ok, mal) => { const id = ++n; pend.set(id, [ok, mal]); edge.stdio[3].write(JSON.stringify({ id, method, params, ...(s ? { sessionId: s } : {}) }) + '\0'); });
async function ver(f, ...a) {
  const r = await cdp('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, returnByValue: true });
  if (r.exceptionDetails) throw new Error('No pude leer la página de FM.');
  return r.result.value;
}
async function hasta(f, que, ms = 20000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { let v; try { v = await f(); } catch (e) { if (/cerró/.test(e.message)) throw e; } if (v) return v; await espera(250); }
  throw new Error(`FM no respondió: ${que}.`);
}
async function pulsar({ x, y }) {
  const host = await ver(() => location.host);
  if (!LOCAL && host !== new URL(cfg.url).host) throw new Error('La ventana ya no está en FM.');
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
// Único punto donde se buscan botones: solo estos, por su texto exacto. Nada más se puede pulsar.
const MENU = { menuBuscar: 'HeaderSEARCH', menuPasajeros: 'HeaderPASSENGER' };
const PERMITIDOS = { botonBuscar: 'Search', aceptarAviso: 'OK' };
const boton = cual => ver((cual, texto) => {
  for (const e of document.querySelectorAll('span,div,button,a,li')) {
    if (e.children.length || e.textContent.trim() !== texto) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (cual === 'botonBuscar' && !e.closest('button')) continue;
    if (cual === 'aceptarAviso' && !/Too Many Records/i.test(document.body.innerText)) continue;
    const top = document.elementFromPoint(x, y); if (!top || !(e.contains(top) || top.contains(e))) continue;
    return { x, y };
  }
  return null;
}, cual, PERMITIDOS[cual]);
const centro = id => ver(id => {
  const e = document.getElementById(id); if (!e) return null;
  const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
  return top && (e.contains(top) || top.contains(e)) ? { x, y } : null;
}, id);
async function menu(cual) {
  if (!await centro(MENU[cual])) await pulsar(await hasta(() => centro('applicationsLink'), 'icono del menú'));
  await hasta(() => centro(MENU[cual]), 'menú ' + MENU[cual]);
  await espera(500);                                  // termina de abrirse
  await pulsar(await hasta(() => centro(MENU[cual]), 'menú ' + MENU[cual]));
}
async function escribir(sel, texto) {
  const hay = await ver(s => { const e = document.querySelector(s); if (!e) return false; e.focus(); e.select(); return document.activeElement === e; }, sel);
  if (!hay) throw new Error('No encontré un campo de la búsqueda.');
  await cdp('Input.insertText', { text: texto });
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  const quedo = await ver(s => document.querySelector(s).value, sel);
  if (quedo.toUpperCase() !== texto) throw new Error('Un campo de la búsqueda no quedó bien escrito.');
}
const campo = c => `[id$="SEARCH_searchForm_${c}_input"]`;
const filas = () => ver(() => [...document.querySelectorAll('[id^="flightsearch_result"]')].filter(e => /^flightsearch_result\d+$/.test(e.id) && e.getBoundingClientRect().width)
  .map(e => { const t = e.innerText.replace(/\s+/g, ' ').toUpperCase(); const m = t.match(/([A-Z0-9]{2}) ?(\d{1,4}[A-Z]?) (\d\d-[A-Z]{3}-\d{4}) ?([A-Z]{3}) ?([A-Z]{3}) ?[A-Z]?(\d\d:\d\d)/);
    // Solo datos del vuelo: el nombre y el teléfono del Load Controller se descartan aquí.
    return m && { id: e.id, vuelo: m[1] + m[2], cod: m[1], num: m[2], fecha: m[3], origen: m[4], destino: m[5], salida: m[6], matricula: (t.match(/\b(HK\d{4}[A-Z]?|N\d{1,5}[A-Z]{0,2})\b/) || [''])[0],
      sala: ((document.getElementById(e.id + '_gate')?.textContent ?? '').toUpperCase().match(/\bGTE\s+([A-Z0-9]{1,5})\b/) || ['', ''])[1] }; }).filter(Boolean));
async function buscar(fecha, origen, destino) {
  if (await ver(() => !location.hash.startsWith('#SEARCH'))) await menu('menuBuscar');
  await hasta(() => ver(s => !!document.querySelector(s)?.getBoundingClientRect().width, campo('departurePort')), 'pantalla de búsqueda');
  await escribir(campo('opCarrier'), cfg.aerolinea);
  await escribir('[id$="SEARCH_searchForm_flightDate"] input', fecha);
  await escribir(campo('departurePort'), origen);
  await escribir(campo('arrivalport'), destino);
  await pulsar(await hasta(() => boton('botonBuscar'), 'botón buscar'));
  await espera(LOCAL ? 300 : 3000);
  let muchos = false;
  const lista = await hasta(async () => {
    const ok = await boton('aceptarAviso'); if (ok) { muchos = true; await pulsar(ok); return null; }
    const f = await filas();
    if (f.length) return f.every(v => v.fecha === fecha && v.origen === origen && v.destino === destino) ? f : null;
    return await ver(() => /No flights matching/i.test(document.body.innerText)) ? [] : null;
  }, `búsqueda ${origen}-${destino}`);
  return { lista, muchos };
}
const leerPax = () => ver(() => {
  const o = {}; for (const f of document.querySelectorAll('.pax-total-table .pax-row')) {
    if (!f.getBoundingClientRect().width) continue;
    const c = [...f.querySelectorAll('.pax-cell')].map(x => x.textContent.trim());
    const v = c.at(-1); if (/^(Booked|Accepted)$/.test(c[0]) && /^\d{1,3}$/.test(v)) o[c[0]] = Number(v);
  } return 'Booked' in o && 'Accepted' in o ? o : null;
});
async function pasajeros(v) {
  const clave = `${v.cod}_${v.num}__${v.fecha.slice(0, 2)}${v.fecha.slice(3, 6)}${v.fecha.slice(9)}_${v.origen}`;
  const p = await ver(id => { const e = document.getElementById(id + '_flight'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(20, r.width / 2), y: r.y + r.height / 2 }; }, v.id);
  if (!p) throw new Error('No encontré el vuelo en la lista.');
  await pulsar(p);
  await hasta(() => ver(k => location.hash === '#RAMP-' + k, clave), `abrir ${v.vuelo}`);
  await menu('menuPasajeros');
  await hasta(() => ver(k => location.hash === '#PASSENGER-' + k, clave), `pasajeros de ${v.vuelo}`);
  await espera(LOCAL ? 200 : 1500);
  return hasta(async () => { const a = await leerPax(); await espera(400); const b = await leerPax(); return a && JSON.stringify(a) === JSON.stringify(b) ? b : null; }, `cifras de ${v.vuelo}`);
}

// Cierra la vista de cada vuelo abierto con su X. No guarda ni cambia nada; FM vuelve a la lista.
async function cerrar() {
  for (let i = 0; i < 12; i++) {
    const id = await ver(() => document.querySelector('[id^="flightTopDetails_close_"]')?.id); if (!id) break;
    await pulsar(await hasta(() => centro(id), 'cerrar el vuelo', 8000));
    await hasta(() => ver(id => !document.getElementById(id), id), 'cerrar el vuelo', 8000);
  }
  if (await ver(() => !location.hash.startsWith('#SEARCH'))) await menu('menuBuscar');
}
async function llenar(id, valor, obligatorio = true) {
  const ok = await ver(id => { const e = document.getElementById(id); if (!e) return false; e.focus(); e.select(); return document.activeElement === e; }, id);
  if (!ok) { if (obligatorio) throw new Error('no encontré el campo ' + id); return; }
  await cdp('Input.insertText', { text: valor });
  if (await ver(id => document.getElementById(id).value.length, id) !== valor.length) throw new Error('el campo ' + id + ' no quedó completo');
}
const tapar = t => [FM_CLAVE, FM_USUARIO, FM_ORGANIZACION, FM_OFICINA].filter(Boolean).reduce((x, k) => x.split(k).join('***'), t);
// Solo frases de error o de verificación de la página de ingreso, para saber por qué no entró.
const motivo = async () => tapar((await ver(() => document.body.innerText.split('\n').map(x => x.trim())
  .filter(x => x.length > 12 && /invalid|incorrect|expired|lock|denied|block|verif|one.?time|captcha|robot|failed|error|not authori|must be changed/i.test(x)).slice(0, 4).join(' / '))) || 'sin mensaje en la página');

let pestana;
async function abrirFM(targetId) {
  pestana = targetId;
  sesion = (await cdp('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  await cdp('Page.enable'); await cdp('Page.navigate', { url: cfg.url });
}
async function ingresar() {
  if (!LOCAL && await ver(() => location.protocol + '//' + location.host) !== 'https://' + HOST_INGRESO) throw new Error('la página de ingreso no es la de Amadeus; no escribí la clave');
  await espera(1500);
  await llenar('userAliasInput', FM_USUARIO);
  await llenar('organizationInput', FM_ORGANIZACION);
  if (FM_OFICINA) await llenar('advancedOfficeIdInput', FM_OFICINA, false);
  await llenar('passwordInput', FM_CLAVE); enviada = true;
  const b = await ver(() => { const r = document.getElementById('logi_confirmButton').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, ...b, button: 'left', clickCount: 1 });
  try { await hasta(() => ver(h => location.host === h && !!document.getElementById('applicationsLink'), new URL(cfg.url).host), 'entrada a FM', 60000); }
  catch { const m = await motivo(); mudo = m === 'sin mensaje en la página'; throw new Error('no entró: ' + m); }
}
const enFM = () => ver(h => location.host === h && !!document.getElementById('applicationsLink'), new URL(cfg.url).host);
// Qué tapaba la pantalla cuando FM se trabó. Solo nombres internos y palabras conocidas: nunca textos, porque FM muestra nombres.
const pantalla = () => ver(() => {
  const x = document.querySelector('[id^="flightTopDetails_close_"]'), q = (x ?? document.getElementById('applicationsLink'))?.getBoundingClientRect();
  const e = q && document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2), t = document.body.innerText;
  return `vista ${location.hash.slice(1).split('-')[0]}, encima ${e ? [e.tagName, e.id, e.getAttribute('class')].filter(Boolean).join(' ').slice(0, 120) : 'nada'}, palabras ${['session', 'expired', 'error', 'warning', 'loading', 'please wait', 'too many', 'locked', 'not available', 'unable'].filter(p => t.toLowerCase().includes(p)).join(', ') || 'ninguna'}`;
});
let recargas = 0, reingresos = 0;
const trabados = new Set();
// Si un vuelo se traba y no se deja cerrar, se vuelve a abrir FM y se sigue con los demás. No guarda ni cambia nada.
async function recargar(v) {
  const que = `FM se trabó en ${v.vuelo} (${await pantalla().catch(() => 'pantalla sin leer')}).`;
  console.log(process.env.GITHUB_ACTIONS ? '::warning title=FM::' + que : que);
  trabados.add(clave(v));
  if (++recargas > 2) throw new Error('FM se trabó más de dos veces');
  const trabada = pestana, { targetId } = await cdp('Target.createTarget', { url: 'about:blank' }, null);   // pestaña limpia, misma sesión
  await cdp('Target.closeTarget', { targetId: trabada }, null);
  await abrirFM(targetId);
  let dentro; await hasta(async () => (dentro = await enFM()) || await ver(() => !!document.getElementById('passwordInput')), 'volver a abrir FM', 60000);
  if (!dentro) { if (reingresos++) throw new Error('FM cerró la sesión dos veces'); await ingresar(); }
  await espera(LOCAL ? 300 : 2000);
  console.log('FM recargado; sigo con los demás vuelos.');
}

const ahoraBogota = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16);
let paso = 'abrir FM', mudo = false, bien = false, enviada = false;
const vuelos = [], salas = [], avisos = [];
const inicio = Date.now(), sinTiempo = () => Date.now() - inicio > cfg.max_minutos * 60e3;
const grave = e => /cerró|ya no está/.test(e.message);
try {
  await abrirFM((await cdp('Target.getTargets', {}, null)).targetInfos.find(t => t.type === 'page').targetId);
  await hasta(() => ver(() => !!document.getElementById('passwordInput')), 'página de ingreso', 60000);
  console.log('Página de ingreso: disponible');
  paso = 'ingresar';
  await ingresar();
  console.log('Ingreso a FM: correcto');
  paso = 'buscar vuelos';
  await espera(LOCAL ? 0 : 2000);
  let seguidos = 0;                                   // fallos seguidos: si FM deja de responder, se para
  let faltan = pedidos;
  const fallidos = new Set();
  const falla = async (e, vs) => { if (grave(e) || ++seguidos >= 3) throw e; vs.forEach(v => fallidos.add(clave(v))); try { await cerrar(); } catch { await espera(LOCAL ? 300 : 5000); try { await cerrar(); } catch (e) { if (grave(e)) throw e; await recargar(vs[0]); } } };
  // Primero la fecha del vuelo; luego se repiten los que fallaron; al final, el día anterior.
  leer: for (const [atras, repetir] of [[0, false], [0, true], [1, false]]) {
    const grupos = new Map();
    for (const v of faltan) {
      if (trabados.has(clave(v))) continue;            // se vuelve a probar en la próxima corrida
      if (repetir && !fallidos.has(clave(v))) continue;
      if (atras && v.solo_sala) continue;
      if (atras && Number(v.hora.slice(11, 13)) >= 16) continue;
      const [o, de] = v.sentido === 'salida' ? [cfg.base, v.ciudad] : [v.ciudad, cfg.base];
      const f = fechaFM(minutos(v.hora) - atras * 1440), k = [f, o, de].join('|');
      grupos.set(k, [...(grupos.get(k) ?? []), v]);
    }
    for (const [k, deRuta] of grupos) {
      if (sinTiempo()) { avisos.push(`Se acabó el tiempo (${cfg.max_minutos} min).`); break leer; }
      const [fecha, o, de] = k.split('|');
      let r; try { r = await buscar(fecha, o, de); seguidos = 0; }
      catch (e) { console.log(`REINTENTO ${o}-${de}: ${e.message}`); await falla(e, deRuta); continue; }
      for (const v of deRuta) {
        const f = r.lista.find(x => esEse(v, x)); if (!f) continue;
        if (v.sentido === 'salida' && !salas.some(s => clave(s) === clave(v))) salas.push({ sentido: v.sentido, vuelo: v.vuelo, hora: v.hora, sala: f.sala, leido: ahoraBogota() });
        if (v.solo_sala && !SALAS_BUS.includes(f.sala)) continue;
        try {
          await hasta(() => ver(id => !!document.getElementById(id)?.getBoundingClientRect().width, f.id), 'volver a la lista');
          const p = await pasajeros(f); seguidos = 0;
          vuelos.push({ sentido: v.sentido, vuelo: v.vuelo, hora: v.hora, reservados: p.Booked, aceptados: p.Accepted, leido: ahoraBogota() });
          await cerrar();
        } catch (e) { console.log(`REINTENTO ${v.vuelo}: ${e.message}`); await falla(e, deRuta.slice(deRuta.indexOf(v))); break; }
        await espera(LOCAL ? 0 : 500);
      }
    }
    const ya = new Set([...vuelos, ...salas.filter(s => !SALAS_BUS.includes(s.sala) && pedidos.some(v => v.solo_sala && clave(v) === clave(s)))].map(clave)); faltan = pedidos.filter(v => !ya.has(clave(v)));
    if (!faltan.length) break;
  }
  for (const v of faltan) avisos.push(`${v.vuelo}: sin ${v.solo_sala ? 'sala' : 'dato'} en FM.`);
  if (pedidos.length && !vuelos.length && !salas.length) throw new Error('no se leyó ningún vuelo');
  bien = true;
} catch (e) { avisos.push(`${paso}: ${tapar(e.message)}`); console.log(`FALLÓ al ${paso}: ${tapar(e.message)}`); }
finally {
  if (edge.exitCode === null) { await Promise.race([cdp('Browser.close', {}, null).catch(() => {}), espera(4000)]); await espera(800); }
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch {}
}
if (vuelos.length || salas.length) {                  // si no se leyó nada, no se pisa el archivo anterior
  writeFileSync(SALIDA, JSON.stringify({ leido: ahoraBogota(), completo: bien && !avisos.length, avisos, vuelos, salas }, null, 1));
}
for (const v of vuelos) console.log(`PASAJEROS|${clave(v)}|${v.reservados}|${v.aceptados}`);
if (process.env.GITHUB_ACTIONS && vuelos.length) console.log("::notice title=Pasajeros::" + vuelos.map(v => `${clave(v)}|${v.reservados}|${v.aceptados}`).join(";"));
for (const a of new Set(avisos)) console.log('AVISO:', a);
console.log(`RESULTADO: ${vuelos.length} vuelos con pasajeros y ${salas.filter(s => s.sala).length} salas, de ${pedidos.length} vuelos pedidos, en ${Math.round((Date.now() - inicio) / 1000)} s. ${bien ? 'Terminó bien.' : 'NO terminó bien.'}`);
// 2 = FM rechazó el ingreso con un mensaje. 3 = se envió la clave, FM no abrió y no dijo por qué (lento o caído).
process.exit(bien ? 0 : enviada && paso === 'ingresar' ? (mudo ? 3 : 2) : 1);
