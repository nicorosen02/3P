'use strict';

/**
 * Cuarta fuente: se carga pegando el mensaje tal como llega (WhatsApp), sin
 * tener que ordenarlo. Ejemplos que tiene que entender:
 *
 *   1545/1550 BB y mep.          -> compra 1545, venta 1550, "BB y mep"
 *   1,2025/1,205 eu chico.       -> 1,2025 / 1,205, "eu chico"
 *   0,75 manchados y cara chica. -> un solo valor
 *   1.21 vendo euros de 200      -> un solo valor
 *   Buen dia                     -> nota, no cotizacion
 *   Tomo cara chica al 1%.       -> nota, aunque tenga un numero adentro
 *
 * La regla que separa cotizacion de comentario es la posicion: si el renglon
 * ARRANCA con el numero, es una cotizacion; si arranca con palabras, es una
 * nota. Sin eso, "Tomo ... al 1%" entraba como si fuera un precio.
 */

/**
 * Ojo: aca el punto y la coma son SIEMPRE decimales, al reves que en las
 * paginas. En estos mensajes nadie escribe separador de miles, y "1.205"
 * quiere decir 1,205 (euro), no mil doscientos cinco.
 */
function parseNumeroManual(txt) {
  const n = Number(String(txt).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const NUMERO = String.raw`\d+(?:[.,]\d+)?`;
// Arranca el renglon, un numero, opcionalmente "/" y otro numero, y el resto
// del renglon es la etiqueta.
const RENGLON = new RegExp(String.raw`^\s*(${NUMERO})\s*(?:/\s*(${NUMERO}))?\s*(.*)$`);

function limpiarEtiqueta(txt) {
  return String(txt)
    .replace(/\s+/g, ' ')
    .replace(/[.,;]+$/, '')
    .trim();
}

/**
 * Convierte el mensaje pegado en items (nombre, compra, venta) mas las lineas
 * sueltas que no son cotizaciones.
 *
 * Los numeros se guardan tambien como texto (txtCompra / txtVenta) para
 * mostrarlos igual que como los escribieron: redondear 1,2025 a 1,2 seria
 * perder plata.
 */
function parseManual(texto) {
  const items = [];
  const notas = [];

  for (const linea of String(texto || '').split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia) continue;

    const m = limpia.match(RENGLON);
    if (!m) {
      notas.push(limpiarEtiqueta(limpia));
      continue;
    }

    const compraCruda = m[2] ? m[1] : null; // con "/" el primero es la compra
    const ventaCruda = m[2] || m[1]; // sin "/" hay un solo valor
    const etiqueta = limpiarEtiqueta(m[3]);

    items.push({
      nombre: etiqueta || 'sin nombre',
      compra: compraCruda == null ? null : parseNumeroManual(compraCruda),
      venta: parseNumeroManual(ventaCruda),
      txtCompra: compraCruda,
      txtVenta: ventaCruda,
    });
  }

  return { items, notas };
}

/** Arma la fuente con la forma que espera el resto de la app. */
function fuenteManual(guardado = {}) {
  const texto = guardado.texto || '';
  const { items, notas } = parseManual(texto);
  return {
    id: 'manual',
    titulo: guardado.titulo || '3P',
    url: null,
    manual: true,
    ok: true,
    items,
    notas,
    texto,
    ts: guardado.ts || 0,
    nota: null,
    // En el encabezado se muestra el primer renglon cargado: en estos mensajes
    // el dolar viene siempre primero.
    predeterminado: items.length ? items[0].nombre : null,
  };
}

module.exports = { parseManual, fuenteManual, parseNumeroManual };
