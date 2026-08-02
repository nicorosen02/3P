'use strict';

/**
 * Medidas de la ventana, compartidas por la app y el banco de pruebas visual.
 *
 * La ventana es transparente y la sombra la dibuja el CSS, asi que cada tamaño
 * lleva MARGEN de aire a cada lado: ventana = contenido + MARGEN * 2.
 *
 * La pestaña es la excepcion: va pegada al borde de la pantalla, asi que solo
 * lleva margen del lado de adentro.
 */

const MARGEN = 10;

const conMargen = (width, height) => ({
  width: width + MARGEN * 2,
  height: height + MARGEN * 2,
});

module.exports = {
  MARGEN,
  // El ancho contempla el boton de guardar, que es grande y va pegado al borde.
  BOTON: conMargen(212, 42),
  // Sin margen: la lengüeta ocupa toda su ventana (ver styles.css).
  PESTANA: { width: 26, height: 64 },
  PANEL_MIN: conMargen(276, 120),
  // El alto real lo pide el contenido; este es el de arranque.
  PANEL_DEF: conMargen(324, 300),
};
