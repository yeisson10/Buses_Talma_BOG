// Lector de pasajeros de Amadeus FM. SOLO CONSULTA.
// Hace un único intento de ingreso. Muestra reservados y aceptados; nunca la clave, el usuario ni nombres de personas.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cfg = { url: process.env.FM_URL_LOCAL || 'https://afmgui.si.amadeus.net/1ASIHDFAV/fm/home/RampMobile', aerolinea: 'AV' };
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
    return m && { id: e.id, vuelo: m[1] + m[2], cod: m[1], num: m[2], fecha: m[3], origen: m[4], destino: m[5], salida: m[6], matricula: (t.match(/\b(HK\d{4}[A-Z]?|N\d{1,5}[A-Z]{0,2})\b/) || [''])[0] }; }).filter(Boolean));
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

let paso = 'abrir FM', bien = false, enviada = false;
try {
  const { targetInfos } = await cdp('Target.getTargets', {}, null);
  sesion = (await cdp('Target.attachToTarget', { targetId: targetInfos.find(t => t.type === 'page').targetId, flatten: true }, null)).sessionId;
  await cdp('Page.enable'); await cdp('Page.navigate', { url: cfg.url });
  await hasta(() => ver(() => !!document.getElementById('passwordInput')), 'página de ingreso', 60000);
  console.log('Página de ingreso: disponible');
  paso = 'ingresar';
  if (!LOCAL && await ver(() => location.protocol + '//' + location.host) !== 'https://' + HOST_INGRESO) throw new Error('la página de ingreso no es la de Amadeus; no escribí la clave');
  await espera(1500);
  await llenar('userAliasInput', FM_USUARIO);
  await llenar('organizationInput', FM_ORGANIZACION);
  if (FM_OFICINA) await llenar('advancedOfficeIdInput', FM_OFICINA, false);
  await llenar('passwordInput', FM_CLAVE); enviada = true;
  const b = await ver(() => { const r = document.getElementById('logi_confirmButton').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, ...b, button: 'left', clickCount: 1 });
  try { await hasta(() => ver(h => location.host === h && !!document.getElementById('applicationsLink'), new URL(cfg.url).host), 'entrada a FM', 60000); }
  catch { throw new Error('no entró: ' + await motivo()); }
  console.log('Ingreso a FM: correcto');
  paso = 'buscar vuelos';
  await espera(LOCAL ? 0 : 2000);
  const f = new Date(Date.now() - 5 * 3600e3 + 864e5);
  const { lista } = await buscar(`${String(f.getUTCDate()).padStart(2, '0')}-${MES[f.getUTCMonth()]}-${f.getUTCFullYear()}`, 'BOG', 'MIA');
  if (!lista.length) throw new Error('no salió ningún vuelo BOG-MIA de mañana');
  console.log(`Vuelos BOG-MIA encontrados: ${lista.length}`);
  paso = 'leer pasajeros';
  const v = lista[0], p = await pasajeros(v);
  const hora = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  console.log(`${v.vuelo} | ${v.origen}-${v.destino} | ${v.fecha} ${v.salida} | Reservados: ${p.Booked} | Aceptados: ${p.Accepted} | Leído: ${hora} (hora Bogotá)`);
  bien = true;
} catch (e) { console.log(`FALLÓ al ${paso}: ${tapar(e.message)}`); }
finally {
  if (edge.exitCode === null) { await Promise.race([cdp('Browser.close', {}, null).catch(() => {}), espera(4000)]); await espera(800); }
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch {}
}
console.log(bien ? 'RESULTADO: lectura completa.' : 'RESULTADO: lectura no completada. No repetir sin revisar el motivo.');
// 2 = se envió la clave y FM no dejó entrar: el proceso apaga el horario para no bloquear el usuario.
process.exit(bien ? 0 : enviada && paso === 'ingresar' ? 2 : 1);
