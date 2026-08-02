'use strict';

/**
 * Tests de los parsers contra HTML real guardado en test/fixtures.
 *
 *   npm test
 *
 * Si alguna fuente cambia el markup, esto se pone en rojo antes de que el
 * widget muestre un numero equivocado (o ninguno).
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('fs');
const path = require('path');

const { parseDolarhoy, parseInfobae, parseBna, parseNumber } = require('../src/sources');
const { parseManual, parseNumeroManual, fuenteManual } = require('../src/manual');

const fixture = (nombre) => fs.readFileSync(path.join(__dirname, 'fixtures', nombre), 'utf8');
const porNombre = (items, nombre) => items.find((i) => i.nombre === nombre);

test('parseNumber respeta la convencion de cada fuente', () => {
  assert.equal(parseNumber('$1540'), 1540); // dolarhoy, sin separadores
  assert.equal(parseNumber('$1572,20'), 1572.2); // dolarhoy, coma decimal
  assert.equal(parseNumber('1.508,16'), 1508.16); // infobae, punto de miles
  assert.equal(parseNumber('1.510'), 1510); // infobae, solo miles
  assert.equal(parseNumber('1460,00'), 1460); // BNA billetes
  assert.equal(parseNumber('1476.0000'), 1476); // BNA divisas: punto decimal
  assert.equal(parseNumber('2005.0470'), 2005.047);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber(null), null);
});

test('DolarHoy: junta los recuadros con el cuadro compacto', () => {
  const { items, nota, predeterminado } = parseDolarhoy(fixture('dolarhoy.html'));

  // El mayorista solo esta en el cuadro compacto de abajo, no en los recuadros.
  assert.deepEqual(
    items.map((i) => i.nombre),
    ['Blue', 'Oficial', 'Mayorista', 'MEP', 'CCL', 'Cripto', 'Tarjeta']
  );
  assert.deepEqual(porNombre(items, 'Blue'), { nombre: 'Blue', compra: 1540, venta: 1560 });
  assert.deepEqual(porNombre(items, 'Mayorista'), {
    nombre: 'Mayorista',
    compra: 1438,
    venta: 1439,
  });
  assert.deepEqual(porNombre(items, 'MEP'), { nombre: 'MEP', compra: 1516.8, venta: 1522.1 });

  // El recuadro de tarjeta trae <div class="compra"></div> vacio: la venta no
  // se tiene que colar en la columna de compra.
  assert.deepEqual(porNombre(items, 'Tarjeta'), { nombre: 'Tarjeta', compra: null, venta: 1963 });

  assert.equal(nota, '02/08/26 12:29 AM');
  assert.equal(predeterminado, 'Blue');
});

test('la hora que publica cada pagina se convierte bien', () => {
  // DolarHoy: "02/08/26 12:29 AM" (dd/mm/aa, medianoche pasada).
  const dh = parseDolarhoy(fixture('dolarhoy.html')).publicado;
  assert.equal(new Date(dh).getDate(), 2);
  assert.equal(new Date(dh).getMonth(), 7); // agosto
  assert.equal(new Date(dh).getHours(), 0);
  assert.equal(new Date(dh).getMinutes(), 29);

  // BNA: fecha "31/7/2026" del cuadro + hora "17:04" del pie.
  const bna = parseBna(fixture('bna.html')).publicado;
  assert.equal(new Date(bna).getDate(), 31);
  assert.equal(new Date(bna).getMonth(), 6); // julio
  assert.equal(new Date(bna).getHours(), 17);
  assert.equal(new Date(bna).getMinutes(), 4);
});

test('Infobae: saca las dos puntas de los recuadros, no del encabezado', () => {
  const { items, predeterminado, publicado } = parseInfobae(fixture('infobae.html'));

  assert.deepEqual(
    items.map((i) => i.nombre),
    ['Blue', 'Oficial', 'Mayorista', 'MEP', 'CCL', 'Tarjeta']
  );
  // "Dolar Libre" es el blue, y va con compra y venta. El encabezado de la
  // pagina publica un solo valor (y a veces distinto): no se usa.
  assert.deepEqual(porNombre(items, 'Blue'), { nombre: 'Blue', compra: 1540, venta: 1560 });
  assert.deepEqual(porNombre(items, 'MEP'), {
    nombre: 'MEP',
    compra: 1517.6554,
    venta: 1518.3681,
  });
  assert.deepEqual(porNombre(items, 'Tarjeta'), { nombre: 'Tarjeta', compra: 1898, venta: 1963 });
  assert.ok(items.every((i) => i.compra != null));
  assert.equal(predeterminado, 'Blue');

  // Cada cotizacion trae su hora exacta; de la fuente se toma la mas reciente.
  assert.equal(new Date(publicado).toISOString(), '2026-07-31T19:55:58.000Z');
});

test('Banco Nacion: dolar, euro y real del cuadro oficial', () => {
  const { items, nota, predeterminado } = parseBna(fixture('bna.html'));

  assert.deepEqual(
    items.map((i) => i.nombre),
    ['USD', 'Euro', 'Real', 'USD divisa']
  );
  assert.deepEqual(porNombre(items, 'USD'), {
    nombre: 'USD',
    compra: 1460,
    venta: 1510,
    tag: null,
  });
  assert.deepEqual(porNombre(items, 'Euro'), {
    nombre: 'Euro',
    compra: 1660,
    venta: 1760,
    tag: null,
  });
  // El real lo publican cada 100 unidades: se muestra como viene, avisando.
  assert.deepEqual(porNombre(items, 'Real'), {
    nombre: 'Real',
    compra: 28700,
    venta: 30200,
    tag: '×100',
  });
  assert.deepEqual(porNombre(items, 'USD divisa'), {
    nombre: 'USD divisa',
    compra: 1476,
    venta: 1485,
  });

  assert.equal(nota, 'al 31/7/2026 · 17:04');
  assert.equal(predeterminado, 'USD');
});

test('un HTML que no es el esperado falla fuerte, no devuelve vacio', () => {
  for (const parse of [parseDolarhoy, parseInfobae, parseBna]) {
    assert.throws(() => parse('<html><body>nada que ver</body></html>'));
  }
});

test('los tres coinciden en el oficial y el blue del dia', () => {
  const dh = parseDolarhoy(fixture('dolarhoy.html')).items;
  const ib = parseInfobae(fixture('infobae.html')).items;
  const bna = parseBna(fixture('bna.html')).items;

  assert.equal(porNombre(dh, 'Blue').venta, porNombre(ib, 'Blue').venta);
  assert.equal(porNombre(dh, 'Blue').compra, porNombre(ib, 'Blue').compra);
  assert.equal(porNombre(dh, 'Oficial').venta, porNombre(ib, 'Oficial').venta);
  // El oficial que publican los diarios es el billete del Nacion.
  assert.equal(porNombre(bna, 'USD').venta, porNombre(dh, 'Oficial').venta);
  assert.equal(porNombre(bna, 'USD').compra, porNombre(dh, 'Oficial').compra);
});

// --------------------------------------------------------------------------
// La cuarta fuente: el mensaje que se pega a mano.
// --------------------------------------------------------------------------

test('parseNumeroManual toma punto y coma como decimales', () => {
  // Al reves que en las paginas: aca "1.205" es el euro, no mil doscientos cinco.
  assert.equal(parseNumeroManual('1.205'), 1.205);
  assert.equal(parseNumeroManual('1,205'), 1.205);
  assert.equal(parseNumeroManual('1545'), 1545);
  assert.equal(parseNumeroManual('5,20'), 5.2);
});

test('mensaje a mano: separa cotizaciones de comentarios', () => {
  const mensaje = [
    '1545/1550 BB y mep.',
    '1,5/1,75 usdt.',
    '1,2025/1,205 eu chico.',
    '5,20/5,10 real.',
    '0,75 manchados y cara chica.',
  ].join('\n');

  const { items, notas } = parseManual(mensaje);

  assert.equal(notas.length, 0);
  assert.deepEqual(
    items.map((i) => i.nombre),
    ['BB y mep', 'usdt', 'eu chico', 'real', 'manchados y cara chica']
  );
  assert.deepEqual(items[0], {
    nombre: 'BB y mep',
    compra: 1545,
    venta: 1550,
    txtCompra: '1545',
    txtVenta: '1550',
  });
  // Sin "/" hay un solo valor: es venta, no compra.
  assert.equal(items[4].compra, null);
  assert.equal(items[4].venta, 0.75);
  // El texto original se guarda para mostrarlo sin redondear.
  assert.equal(items[2].txtCompra, '1,2025');
  assert.equal(items[2].venta, 1.205);
});

test('mensaje a mano: una linea que arranca con palabras es nota, no precio', () => {
  const mensaje = [
    'Buen dia',
    '1550/1555 usd.',
    '1.21 vendo euros de 200',
    '1.40/1.45  libra.',
    '',
    'Tomo cara chica y billetes manchados al 1%. (no deteriorados)',
  ].join('\n');

  const { items, notas } = parseManual(mensaje);

  assert.deepEqual(
    items.map((i) => i.nombre),
    ['usd', 'vendo euros de 200', 'libra']
  );
  // "al 1%" tiene un numero adentro, pero el renglon arranca con palabras.
  assert.deepEqual(notas, [
    'Buen dia',
    'Tomo cara chica y billetes manchados al 1%. (no deteriorados)',
  ]);
});

test('la fuente manual arranca vacia y sin romperse', () => {
  const vacia = fuenteManual();
  assert.equal(vacia.id, 'manual');
  assert.equal(vacia.titulo, '3P');
  assert.equal(vacia.ok, true);
  assert.deepEqual(vacia.items, []);
  assert.equal(vacia.predeterminado, null);

  // El encabezado muestra el primer renglon cargado.
  const cargada = fuenteManual({ texto: '1550/1555 usd.\n5.20/5.05 real.', titulo: 'Arghal' });
  assert.equal(cargada.titulo, 'Arghal');
  assert.equal(cargada.predeterminado, 'usd');
});
