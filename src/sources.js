'use strict';

/**
 * Lectura de las tres fuentes de cotizacion. Sin dependencias: cada fuente
 * expone HTML plano y se parsea con expresiones regulares acotadas al bloque
 * que interesa. Si alguna cambia el markup, falla esa sola fuente y el resto
 * sigue andando (ver fetchAll).
 */

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const TIMEOUT_MS = 12000;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
};

/** Sustituye una entidad por su caracter, salvo que rompa el markup (< > &). */
function safeChar(codePoint, original) {
  if (codePoint < 0x20 || [0x26, 0x3c, 0x3e].includes(codePoint)) return original;
  return String.fromCodePoint(codePoint);
}

function decodeEntities(str) {
  return String(str)
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => safeChar(parseInt(hex, 16), m))
    .replace(/&#(\d+);/g, (m, dec) => safeChar(parseInt(dec, 10), m))
    .replace(/&([a-z]+);/gi, (m, name) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m
    );
}

function clean(str) {
  return decodeEntities(str).replace(/\s+/g, ' ').trim();
}

/**
 * Los tres sitios mezclan convenciones, asi que el separador se deduce:
 *   "1.508,16" -> 1508.16   (coma decimal, punto de miles)
 *   "1476.0000" -> 1476     (BNA divisas: punto decimal, 4 decimales)
 *   "1.510"    -> 1510      (punto de miles: 3 digitos justos a la derecha)
 *   "$1540"    -> 1540
 */
function parseNumber(raw) {
  if (raw == null) return null;
  let txt = String(raw).replace(/[^\d.,-]/g, '');
  if (!txt) return null;

  const tieneComa = txt.includes(',');
  const puntos = (txt.match(/\./g) || []).length;

  if (tieneComa) {
    // La coma manda como decimal; los puntos son separador de miles.
    txt = txt.replace(/\./g, '').replace(',', '.');
  } else if (puntos === 1) {
    // Un solo punto: es de miles solo si deja exactamente 3 digitos a la derecha.
    const decimales = txt.length - txt.indexOf('.') - 1;
    if (decimales === 3) txt = txt.replace('.', '');
  } else if (puntos > 1) {
    txt = txt.replace(/\./g, '');
  }

  const value = Number(txt);
  return Number.isFinite(value) ? value : null;
}

/**
 * Fecha y hora que publica la propia pagina, para saber de cuando es el precio
 * (no cuando lo leimos nosotros). Cada una la escribe distinto.
 */

/** DolarHoy: "02/08/26 01:04 AM" (dd/mm/aa). */
function fechaDolarhoy(txt) {
  const m = String(txt).match(/(\d{1,2})\/(\d{1,2})\/(\d{2})\s+(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]/);
  if (!m) return null;
  const pm = m[6].toLowerCase() === 'p';
  const hora = (Number(m[4]) % 12) + (pm ? 12 : 0);
  const t = new Date(2000 + Number(m[3]), Number(m[2]) - 1, Number(m[1]), hora, Number(m[5]));
  return Number.isFinite(t.getTime()) ? t.getTime() : null;
}

/** BNA: fecha "31/7/2026" en el cuadro y hora "17:04" al pie. */
function fechaBna(fecha, hora) {
  const f = String(fecha).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!f) return null;
  const h = String(hora || '').match(/(\d{1,2}):(\d{2})/);
  const t = new Date(
    Number(f[3]),
    Number(f[2]) - 1,
    Number(f[1]),
    h ? Number(h[1]) : 0,
    h ? Number(h[2]) : 0
  );
  return Number.isFinite(t.getTime()) ? t.getTime() : null;
}

/** Etiquetas canonicas para que las tres fuentes se lean igual. */
const NOMBRES = [
  [/blue|libre/i, 'Blue'],
  [/oficial|banco naci/i, 'Oficial'],
  [/tarjeta|turista/i, 'Tarjeta'],
  [/mayorista/i, 'Mayorista'],
  [/\bmep\b|bolsa/i, 'MEP'],
  [/contado con liqui|\bccl\b|liqui/i, 'CCL'],
  [/usdc|cripto|digital/i, 'Cripto'],
  [/riesgo/i, 'Riesgo País'],
];

function normalizarNombre(raw) {
  const txt = clean(raw);
  for (const [re, label] of NOMBRES) if (re.test(txt)) return label;
  const corto = txt.replace(/^d[oó]lar\s*/i, '') || txt;
  return corto.charAt(0).toUpperCase() + corto.slice(1).toLowerCase();
}

async function getHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-AR,es;q=0.9',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Deja un solo item por nombre (las paginas repiten el bloque para mobile). */
function dedupe(items) {
  const seen = new Map();
  for (const item of items) {
    const key = item.nombre.toLowerCase();
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

/** Orden de presentacion: primero los que se miran mas seguido. */
const ORDEN = [
  'Blue',
  'Oficial',
  'Mayorista',
  'MEP',
  'CCL',
  'Cripto',
  'Tarjeta',
  'USD',
  'Euro',
  'Real',
  'Riesgo País',
];

function ordenar(items) {
  const peso = (nombre) => {
    const i = ORDEN.indexOf(nombre);
    return i === -1 ? ORDEN.length : i;
  };
  return [...items].sort((a, b) => peso(a.nombre) - peso(b.nombre));
}

// --------------------------------------------------------------------------
// DolarHoy: bloques <a class="titleText">Nombre</a> seguidos de .compra/.venta
// --------------------------------------------------------------------------

const DOLARHOY_URL = 'https://dolarhoy.com/';

/** Primer <div class="val"> del bloque (algunos traen style inline). */
const VAL_RE = /<div class="val"[^>]*>([^<]*)</;

function parseDolarhoy(rawHtml) {
  const html = decodeEntities(rawHtml);
  const items = [];
  const bloque = /class="titleText"[^>]*>([^<]+)<\/a>([\s\S]*?)(?=class="titleText"|$)/g;
  let m;
  while ((m = bloque.exec(html)) !== null) {
    const etiqueta = clean(m[1]);
    if (!/d[oó]lar|contado con liqui/i.test(etiqueta)) continue;

    // El recuadro se acota a su propio bloque .values: el ultimo del listado
    // arrastra el resto del documento y sin este corte se mezclan los valores.
    const desde = m[2].indexOf('<div class="values">');
    if (desde === -1) continue;
    const values = m[2].slice(desde, desde + 1500);

    // "Dolar tarjeta" trae <div class="compra"></div> vacio, asi que cada lado
    // se busca dentro de su propia mitad y no cruzando el separador.
    const corte = values.indexOf('<div class="venta"');
    const mitadCompra = corte === -1 ? values : values.slice(0, corte);
    const mitadVenta = corte === -1 ? '' : values.slice(corte);

    const compra = parseNumber((mitadCompra.match(VAL_RE) || [])[1]);
    const venta = parseNumber((mitadVenta.match(VAL_RE) || [])[1]);
    if (compra == null && venta == null) continue;

    items.push({ nombre: normalizarNombre(etiqueta), compra, venta });
  }
  // Ademas de los recuadros grandes, la home trae un cuadro compacto con
  // filas que no estan arriba (el mayorista, sobre todo).
  const compacta =
    /<a href="\/cotizacion[a-z]+"><div class="title">([^<]+)<\/div><div class="compra">([\d.,]*)<\/div><div class="venta">([\d.,]*)<\/div>/g;
  while ((m = compacta.exec(html)) !== null) {
    const compra = parseNumber(m[2]);
    const venta = parseNumber(m[3]);
    if (compra == null && venta == null) continue;
    items.push({ nombre: normalizarNombre(m[1]), compra, venta });
  }

  if (!items.length) throw new Error('no se encontraron cotizaciones en el HTML');

  const fecha = clean((html.match(/Actualizado por [uú]ltima vez:\s*([^<]+)</i) || [])[1] || '');
  return {
    items: ordenar(dedupe(items)),
    nota: fecha || null,
    publicado: fechaDolarhoy(fecha),
    predeterminado: 'Blue',
  };
}

// --------------------------------------------------------------------------
// Infobae: carrusel .exchange-dolar-item, un valor por dolar + variacion 24hs
// --------------------------------------------------------------------------

const INFOBAE_URL = 'https://www.infobae.com/economia/divisas/dolar-hoy/';

/**
 * Los recuadros de "OTRAS MONEDAS" (los unicos que traen compra Y venta) los
 * dibuja JavaScript, pero los datos vienen servidos en el HTML: cada recuadro
 * es un <currencies-chart> con un JSON que incluye buyValue, sellValue, la
 * hora exacta de la cotizacion y la serie de las ultimas 24 hs.
 *
 * El encabezado de la pagina publica un solo valor por dolar (y a veces
 * distinto del recuadro), asi que no se usa.
 */
const MENSAJE_IB =
  /"ric":"([^"]+)","sellValue":([^,]+),"buyValue":([^,]+),"closeValue":[^,]*,"diff":[^,]*,"utcDate":"([^"]*)"/g;

function parseInfobae(rawHtml) {
  const html = decodeEntities(rawHtml);

  // La propia pagina trae la tabla de equivalencias entre codigo y nombre.
  const titulos = new Map();
  const reTitulos = /\{"ric":"([^"]+)","title":"([^"]+)"/g;
  let t;
  while ((t = reTitulos.exec(html)) !== null) {
    if (!titulos.has(t[1])) titulos.set(t[1], clean(t[2]));
  }

  const items = [];
  const vistos = new Set();
  let publicado = null;
  let m;
  MENSAJE_IB.lastIndex = 0;
  while ((m = MENSAJE_IB.exec(html)) !== null) {
    const [, ric, sell, buy, utc] = m;
    // De cada codigo se toma el primer bloque, que es el de 24 hs.
    if (vistos.has(ric)) continue;
    const titulo = titulos.get(ric);
    if (!titulo || !/d[oó]lar|liqui|mep|ccl/i.test(titulo)) continue;

    const venta = Number(sell);
    const compra = Number(buy);
    if (!Number.isFinite(venta)) continue;
    vistos.add(ric);

    const cuando = Date.parse(utc);
    if (Number.isFinite(cuando)) publicado = Math.max(publicado || 0, cuando);

    items.push({
      nombre: normalizarNombre(titulo),
      compra: Number.isFinite(compra) ? compra : null,
      venta,
    });
  }

  if (!items.length) throw new Error('no se encontraron cotizaciones en el HTML');
  return { items: ordenar(dedupe(items)), nota: null, publicado, predeterminado: 'Blue' };
}

// --------------------------------------------------------------------------
// Banco Nacion: tablas "billetes" y "divisas".
// /Personas responde un desafio JS anti-bot; /Empresas sirve la misma tabla
// oficial en HTML plano, por eso va primero.
// --------------------------------------------------------------------------

const BNA_URLS = ['https://www.bna.com.ar/Empresas', 'https://www.bna.com.ar/Personas'];

function tablaBna(html, id) {
  const desde = html.indexOf(`id="${id}"`);
  if (desde === -1) return null;
  const hasta = html.indexOf('</table>', desde);
  return hasta === -1 ? null : html.slice(desde, hasta);
}

/** Del cuadro del BNA interesan estas tres monedas, en este orden. */
const MONEDAS_BNA = [
  [/dolar\s*u\.?\s*s\.?\s*a/i, 'USD'],
  [/euro/i, 'Euro'],
  [/real/i, 'Real'],
];

function filasBna(tabla) {
  const filas = [];
  const re = /<td class="tit">([^<]+)<\/td>\s*<td[^>]*>([\d.,]+)<\/td>\s*<td[^>]*>([\d.,]+)<\/td>/g;
  let m;
  while ((m = re.exec(tabla)) !== null) {
    filas.push({ titulo: clean(m[1]), compra: parseNumber(m[2]), venta: parseNumber(m[3]) });
  }
  return filas;
}

function parseBna(rawHtml) {
  const html = decodeEntities(rawHtml);
  const billetes = tablaBna(html, 'billetes');
  if (!billetes) throw new Error('no se encontro el cuadro de billetes');

  const filas = filasBna(billetes);
  const items = [];
  for (const [re, nombre] of MONEDAS_BNA) {
    const fila = filas.find((f) => re.test(f.titulo));
    if (!fila) continue;
    // El BNA marca con asterisco lo que cotiza cada 100 unidades (el real):
    // se muestra como lo publica el banco, con el aviso al lado.
    const cada100 = fila.titulo.includes('*');
    items.push({ nombre, compra: fila.compra, venta: fila.venta, tag: cada100 ? '×100' : null });
  }

  // El dolar divisa (transferencias) va aparte del billete.
  const divisas = tablaBna(html, 'divisas');
  const usdDivisa = divisas && filasBna(divisas).find((f) => MONEDAS_BNA[0][0].test(f.titulo));
  if (usdDivisa) {
    items.push({ nombre: 'USD divisa', compra: usdDivisa.compra, venta: usdDivisa.venta });
  }

  if (!items.length) throw new Error('no se encontro ninguna moneda conocida');

  const fecha = clean((billetes.match(/class="fechaCot"[^>]*>([^<]+)</) || [])[1] || '');
  const hora = clean((html.match(/Hora Actualizaci[oó]n:\s*([\d:]+)/i) || [])[1] || '');
  const nota = [fecha && `al ${fecha}`, hora].filter(Boolean).join(' · ');

  return {
    items,
    nota: nota || null,
    publicado: fechaBna(fecha, hora),
    predeterminado: 'USD',
  };
}

async function fetchBna() {
  let ultimoError;
  for (const url of BNA_URLS) {
    try {
      return parseBna(await getHtml(url));
    } catch (err) {
      ultimoError = err;
    }
  }
  throw ultimoError || new Error('BNA sin respuesta');
}

// --------------------------------------------------------------------------

const FUENTES = [
  {
    id: 'dolarhoy',
    titulo: 'DolarHoy',
    url: DOLARHOY_URL,
    leer: async () => parseDolarhoy(await getHtml(DOLARHOY_URL)),
  },
  {
    id: 'infobae',
    titulo: 'Infobae',
    url: INFOBAE_URL,
    leer: async () => parseInfobae(await getHtml(INFOBAE_URL)),
  },
  {
    id: 'bna',
    titulo: 'BNA',
    url: 'https://www.bna.com.ar/Empresas',
    leer: fetchBna,
  },
];

/**
 * Lee las tres fuentes en paralelo. Una que falle no tumba a las otras: se
 * devuelve con ok:false y el llamador decide si muestra el ultimo valor bueno.
 */
async function fetchAll() {
  const resultados = await Promise.all(
    FUENTES.map(async (fuente) => {
      const base = { id: fuente.id, titulo: fuente.titulo, url: fuente.url, ts: Date.now() };
      try {
        const { items, nota, predeterminado, publicado } = await fuente.leer();
        return { ...base, ok: true, items, nota, predeterminado, publicado: publicado || null };
      } catch (err) {
        return { ...base, ok: false, items: [], nota: null, error: String(err.message || err) };
      }
    })
  );
  return { ts: Date.now(), fuentes: resultados };
}

module.exports = { fetchAll, FUENTES, parseDolarhoy, parseInfobae, parseBna, parseNumber };
