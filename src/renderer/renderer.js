'use strict';

const api = window.tresP;

const $ = (id) => document.getElementById(id);
const elBoton = $('boton');
const elFuentes = $('fuentes');
const elActualizado = $('actualizado');
const elPrecio = $('botonPrecio');
const elEtiqueta = $('botonEtiqueta');

// Como lo escriben las paginas: entero pelado, o dos decimales completos
// (1.576,30 y no 1.576,3).
const nfEntero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const nfDecimal = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatear = (n) => (Number.isInteger(n) ? nfEntero : nfDecimal).format(n);

/** Logos bajados de cada sitio (ver README). La fuente propia usa monograma. */
const LOGOS = {
  dolarhoy: '../../assets/logos/dolarhoy.png',
  infobae: '../../assets/logos/infobae.png',
  bna: '../../assets/logos/bna.png',
};

let ultimo = { ts: 0, fuentes: [], cargando: false, abiertas: [] };
let abiertas = new Set();
let editando = false; // editor del mensaje cargado a mano
let editandoOrden = false; // editor del orden de las fuentes
let borrador = null; // { titulo, texto } mientras se edita la fuente manual

// --------------------------------------------------------------------- ui ---

function crear(tag, clase, texto) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

/** Los valores cargados a mano se muestran tal cual se escribieron. */
function valor(item, lado) {
  const crudo = lado === 'compra' ? item.txtCompra : item.txtVenta;
  if (crudo) return crudo;
  const n = lado === 'compra' ? item.compra : item.venta;
  return n == null ? null : formatear(n);
}

function ambasPuntas(item) {
  if (!item) return null;
  const compra = valor(item, 'compra');
  const venta = valor(item, 'venta');
  if (compra && venta) return `${compra} / ${venta}`;
  return venta || compra || null;
}

function hace(ts) {
  if (!ts) return 'sin datos';
  const seg = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (seg < 10) return 'recién';
  if (seg < 60) return `hace ${seg} s`;
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const hs = Math.round(min / 60);
  if (hs < 48) return `hace ${hs} h`;
  return `hace ${Math.round(hs / 24)} d`;
}

/** Sin el "hace", para la linea chica de la pildora. */
const haceCorto = (ts) => hace(ts).replace(/^hace /, '');

/** "USD · 3P · 6 min": que dolar, de donde, y de cuando es. */
function etiquetaPildora(top) {
  if (!top) return 'sin datos';
  return [top.item.nombre, top.fuente.titulo, haceCorto(top.fuente.tsCambio)].join(' · ');
}

/** El item que representa a la fuente cuando esta plegada. */
function itemDestacado(fuente) {
  if (!fuente.items.length) return null;
  return fuente.items.find((i) => i.nombre === fuente.predeterminado) || fuente.items[0];
}

// -------------------------------------------------------------- secciones ---

function filaTitulos(hayCompra) {
  const fila = crear('div', 'fila fila--titulos');
  fila.append(crear('span', 'fila__nombre', ''));
  if (hayCompra) fila.append(crear('span', 'fila__num', 'compra'));
  fila.append(crear('span', 'fila__num', 'venta'));
  return fila;
}

function filaItem(item, hayCompra) {
  const fila = crear('div', 'fila');

  const nombre = crear('span', 'fila__nombre', item.nombre);
  if (item.tag) nombre.append(crear('span', 'fila__tag', item.tag));
  nombre.title = item.nombre;
  fila.append(nombre);

  if (hayCompra) {
    const compra = valor(item, 'compra');
    const el = crear('span', 'fila__num fila__num--compra', compra || '—');
    if (!compra) el.classList.add('fila__vacio');
    fila.append(el);
  }

  const venta = valor(item, 'venta');
  const elVenta = crear('span', 'fila__num', venta || '—');
  if (!venta) elVenta.classList.add('fila__vacio');
  fila.append(elVenta);

  return fila;
}

function cuerpoEditor(fuente) {
  const caja = crear('div', 'editor');

  const titulo = crear('input', 'editor__titulo');
  titulo.value = borrador.titulo;
  titulo.placeholder = 'Nombre de la fuente';
  titulo.maxLength = 24;
  titulo.addEventListener('input', () => {
    borrador.titulo = titulo.value;
  });

  const texto = crear('textarea', 'editor__texto');
  texto.value = borrador.texto;
  texto.placeholder = '1545/1550 BB y mep.\n1,2025/1,205 eu chico.\n5,20/5,10 real.';
  texto.spellcheck = false;
  texto.addEventListener('input', () => {
    borrador.texto = texto.value;
  });

  const ayuda = crear(
    'div',
    'editor__ayuda',
    'Pegá el mensaje tal cual llega. Cada renglón que arranque con un número es una cotización (1545/1550 = compra/venta); el resto queda como nota.'
  );

  const aviso = crear('div', 'editor__error');

  const acciones = crear('div', 'editor__acciones');
  const cancelar = crear('button', 'boton-chico', 'Cancelar');
  cancelar.addEventListener('click', () => {
    editando = false;
    borrador = null;
    pintar();
  });

  const compartido = fuente.compartido;
  const guardar = crear(
    'button',
    'boton-chico boton-chico--fuerte',
    compartido ? 'Publicar' : 'Guardar'
  );
  // Publicar sale a la red: hasta que el servidor no confirma, el editor queda
  // abierto con el texto. Cerrarlo antes seria perder el mensaje si falla.
  guardar.addEventListener('click', async () => {
    const rotulo = guardar.textContent;
    guardar.disabled = true;
    cancelar.disabled = true;
    guardar.textContent = compartido ? 'Publicando…' : 'Guardando…';
    aviso.textContent = '';

    const r = await api.guardarManual({
      titulo: borrador.titulo.trim() || '3P',
      texto: borrador.texto,
    });

    if (r && r.ok) {
      editando = false;
      borrador = null;
      pintar();
      return;
    }

    guardar.disabled = false;
    cancelar.disabled = false;
    guardar.textContent = rotulo;
    aviso.textContent = `No se pudo publicar (${(r && r.error) || 'sin respuesta'}). El texto sigue acá: probá de nuevo.`;
  });
  acciones.append(cancelar, guardar);

  caja.append(titulo, texto, ayuda, aviso, acciones);
  // El foco va al texto para poder pegar de una.
  setTimeout(() => texto.focus(), 0);
  return caja;
}

function cuerpoFuente(fuente) {
  const cuerpo = crear('div', 'fuente__cuerpo');

  if (fuente.manual && editando) {
    cuerpo.append(cuerpoEditor(fuente));
    return cuerpo;
  }

  if (fuente.viejo) {
    cuerpo.append(
      crear(
        'div',
        'fuente__nota fuente__nota--alerta',
        fuente.manual
          ? `sin conexión · último mensaje ${hace(fuente.ts)}`
          : `sin conexión · ${hace(fuente.ts)}`
      )
    );
  } else if (fuente.nota) {
    cuerpo.append(crear('div', 'fuente__nota', fuente.nota));
  }

  if (!fuente.items.length) {
    if (fuente.manual && fuente.compartido && fuente.error) {
      cuerpo.append(
        crear('div', 'fuente__error', `No se pudo leer el mensaje compartido: ${fuente.error}`)
      );
    } else if (fuente.manual) {
      cuerpo.append(
        crear(
          'div',
          'manual__vacio',
          fuente.compartido
            ? 'Todavía no hay mensaje del día. Cargalo y lo ven todos.'
            : 'Todavía no cargaste nada. Pegá el mensaje del día y queda acá.'
        )
      );
    } else {
      cuerpo.append(crear('div', 'fuente__error', `No se pudo leer: ${fuente.error || 'sin datos'}`));
    }
  } else {
    const hayCompra = fuente.items.some((i) => i.compra != null);
    cuerpo.append(filaTitulos(hayCompra));
    for (const item of fuente.items) cuerpo.append(filaItem(item, hayCompra));
  }

  if (fuente.manual) {
    if (fuente.notas && fuente.notas.length) {
      const notas = crear('div', 'notas');
      for (const n of fuente.notas) notas.append(crear('div', 'nota', n));
      cuerpo.append(notas);
    }
    // Que quede claro que esto no es una nota personal: lo que se guarda acá
    // le reemplaza el mensaje a todo el grupo.
    if (fuente.compartido) {
      cuerpo.append(
        crear(
          'div',
          'manual__compartido',
          fuente.autor ? `Lo ven todos · lo publicó ${fuente.autor}` : 'Lo ven todos'
        )
      );
    }

    const editar = crear(
      'button',
      'manual__editar',
      fuente.items.length || fuente.notas.length ? 'Editar mensaje' : 'Cargar mensaje'
    );
    editar.addEventListener('click', () => {
      editando = true;
      borrador = { titulo: fuente.titulo, texto: fuente.texto || '' };
      pintar();
    });
    cuerpo.append(editar);
  } else if (fuente.url) {
    const vinculo = crear('div', 'fuente__vinculo', `Abrir ${fuente.titulo} ↗`);
    vinculo.addEventListener('click', () => api.abrirUrl(fuente.url));
    cuerpo.append(vinculo);
  }

  return cuerpo;
}

/** El logo del sitio; la fuente propia va con monograma sobre violeta. */
function logoFuente(fuente) {
  const caja = crear('span', 'logo');
  const src = LOGOS[fuente.id];
  if (src) {
    const img = crear('img');
    img.src = src;
    img.alt = '';
    caja.append(img);
  } else {
    caja.classList.add('logo--3p');
    caja.textContent = (fuente.titulo || '3P').slice(0, 2).toUpperCase();
  }
  return caja;
}

function bloqueFuente(fuente) {
  const abierta = abiertas.has(fuente.id);
  const bloque = crear('section', 'fuente');
  bloque.dataset.abierta = abierta ? '1' : '0';

  const cab = crear('button', 'fuente__cab');
  cab.append(logoFuente(fuente));
  cab.append(crear('span', 'fuente__nombre', fuente.titulo));
  cab.append(crear('span', 'fuente__chev', '▶'));

  const dest = itemDestacado(fuente);
  // De cuando es el precio, no de cuando lo leimos (ver cuandoCambio en main).
  const cuando = crear(
    'span',
    'fuente__hace',
    fuente.viejo ? 'sin conexión' : hace(fuente.tsCambio)
  );
  if (fuente.viejo) cuando.classList.add('fuente__nota--alerta');
  cuando.dataset.ts = fuente.tsCambio || 0;
  cab.append(cuando);
  cab.append(crear('span', 'fuente__precio', ambasPuntas(dest) || '—'));

  cab.addEventListener('click', () => {
    if (abiertas.has(fuente.id)) {
      abiertas.delete(fuente.id);
      if (fuente.manual) editando = false;
    } else {
      abiertas.add(fuente.id);
    }
    api.secciones([...abiertas]);
    pintar();
  });

  bloque.append(cab);
  if (abierta) bloque.append(cuerpoFuente(fuente));
  return bloque;
}

// ------------------------------------------------------------- orden ------

/**
 * Editor del orden. El de arriba de todo es, ademas, el que se ve cuando el
 * panel esta cerrado: es una sola decision, no dos.
 */
function bloqueOrden(fuentes) {
  const caja = crear('div', 'orden');
  caja.append(
    crear('div', 'orden__ayuda', 'El primero es el que ves con el panel cerrado.')
  );

  const mover = (desde, hacia) => {
    if (hacia < 0 || hacia >= fuentes.length) return;
    const ids = fuentes.map((f) => f.id);
    const [sacado] = ids.splice(desde, 1);
    ids.splice(hacia, 0, sacado);
    // Se reordena aca mismo para que la lista no parpadee esperando la vuelta.
    ultimo = { ...ultimo, fuentes: ids.map((id) => fuentes.find((f) => f.id === id)) };
    api.orden(ids);
    pintar();
  };

  fuentes.forEach((fuente, i) => {
    const fila = crear('div', 'orden__fila');
    fila.append(logoFuente(fuente));
    fila.append(crear('span', 'orden__nombre', fuente.titulo));
    if (i === 0) fila.append(crear('span', 'orden__marca', 'cerrado'));

    const subir = crear('button', 'orden__btn', '↑');
    subir.disabled = i === 0;
    subir.title = 'Subir';
    subir.addEventListener('click', () => mover(i, i - 1));

    const bajar = crear('button', 'orden__btn', '↓');
    bajar.disabled = i === fuentes.length - 1;
    bajar.title = 'Bajar';
    bajar.addEventListener('click', () => mover(i, i + 1));

    fila.append(subir, bajar);
    caja.append(fila);
  });

  const acciones = crear('div', 'editor__acciones');
  const listo = crear('button', 'boton-chico boton-chico--fuerte', 'Listo');
  listo.addEventListener('click', () => {
    editandoOrden = false;
    pintar();
  });
  acciones.append(listo);
  caja.append(acciones);
  return caja;
}

// ------------------------------------------------------------------ pintar --

/**
 * Lo que se ve con el panel cerrado: la primera fuente del orden que tenga
 * datos. Por eso el editor de orden decide tambien que muestra el boton.
 */
function destacadoGeneral(fuentes) {
  for (const fuente of fuentes) {
    const item = itemDestacado(fuente);
    if (item && (item.venta != null || item.compra != null)) return { item, fuente };
  }
  return null;
}

/**
 * Alto real de las secciones. No sirve el scrollHeight de #fuentes: como tiene
 * flex:1, esa caja se estira hasta llenar la ventana y siempre devolveria el
 * alto actual, con lo cual el panel nunca se achicaria.
 */
function altoContenido() {
  let alto = 0;
  for (const hijo of elFuentes.children) alto += hijo.getBoundingClientRect().height;
  return alto;
}

/** El alto lo manda el contenido: se le avisa al proceso principal. */
function avisarAlto() {
  if (document.body.dataset.modo !== 'panel') return;
  const pie = document.querySelector('.panel__pie');
  api.alto(elBoton.offsetHeight + altoContenido() + pie.offsetHeight + 2);
}

function pintar() {
  document.body.dataset.cargando = ultimo.cargando ? '1' : '0';

  const top = destacadoGeneral(ultimo.fuentes || []);
  elPrecio.textContent = top ? ambasPuntas(top.item) : '—';
  elEtiqueta.textContent = etiquetaPildora(top);
  // El logo de la pildora es el de la fuente que se esta mostrando: si subis
  // Infobae al primer lugar, ves la "i" naranja.
  const marca = logoFuente(top ? top.fuente : { id: 'manual', titulo: '3P' });
  marca.id = 'botonMarca';
  $('botonMarca').replaceWith(marca);

  elActualizado.textContent = ultimo.cargando ? 'actualizando…' : `actualizado ${hace(ultimo.ts)}`;

  const fuentes = ultimo.fuentes || [];
  elFuentes.replaceChildren(
    ...(editandoOrden ? [bloqueOrden(fuentes)] : fuentes.map(bloqueFuente))
  );
  requestAnimationFrame(avisarAlto);
}

// ---------------------------------------------------------------- arrastre --

/**
 * Arrastre y redimension corren contra coordenadas de pantalla del puntero:
 * el proceso principal mueve la ventana por diferencia. Se usa pointer capture
 * para no perder el evento cuando el cursor se va de la ventana.
 */
function hacerArrastrable(handle, { alSoltarSinMover } = {}) {
  let activo = false;
  let inicio = null;
  let movio = false;

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    activo = true;
    movio = false;
    inicio = { x: e.screenX, y: e.screenY };
    handle.setPointerCapture(e.pointerId);
    api.moverInicio({ x: e.screenX, y: e.screenY });
  });

  handle.addEventListener('pointermove', (e) => {
    if (!activo) return;
    if (Math.abs(e.screenX - inicio.x) > 4 || Math.abs(e.screenY - inicio.y) > 4) movio = true;
    api.mover({ x: e.screenX, y: e.screenY });
  });

  const soltar = (e) => {
    if (!activo) return;
    activo = false;
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    api.moverFin();
    // Sin desplazamiento real fue un clic, no un arrastre.
    if (!movio && alSoltarSinMover) alSoltarSinMover();
  };

  handle.addEventListener('pointerup', soltar);
  handle.addEventListener('pointercancel', soltar);
}

function hacerRedimensionable(grip) {
  let activo = false;

  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    activo = true;
    grip.setPointerCapture(e.pointerId);
    api.redimInicio({ x: e.screenX, y: e.screenY });
    e.stopPropagation();
  });

  grip.addEventListener('pointermove', (e) => {
    if (activo) api.redim({ x: e.screenX, y: e.screenY });
  });

  const soltar = (e) => {
    if (!activo) return;
    activo = false;
    if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
    api.redimFin();
  };

  grip.addEventListener('pointerup', soltar);
  grip.addEventListener('pointercancel', soltar);
}

// ------------------------------------------------------------------ arranque -

// La pildora es la misma en los dos estados: un clic abre y el siguiente
// cierra, sin mover el mouse. Arrastrandola se mueve la ventana.
hacerArrastrable(elBoton, { alSoltarSinMover: () => api.alternar() });
// La lengüeta se sube y se baja arrastrandola; un clic seco la abre.
hacerArrastrable($('pestana'), { alSoltarSinMover: () => api.restaurar() });
hacerRedimensionable($('grip'));

$('btnRefrescar').addEventListener('click', () => api.refrescar());
$('btnGuardarBorde').addEventListener('click', () => api.minimizar());
$('btnMinimizar').addEventListener('click', () => api.minimizar());
$('btnEditarOrden').addEventListener('click', () => {
  editandoOrden = !editandoOrden;
  editando = false;
  pintar();
});

// Los botones que viven dentro de una zona de arrastre necesitan esto: si no,
// el pointerdown del handle se queda con el evento y el clic no llega.
for (const id of ['btnRefrescar', 'btnMinimizar']) {
  $(id).addEventListener('pointerdown', (e) => e.stopPropagation());
}

document.addEventListener('keydown', (e) => {
  const escribiendo = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (e.key === 'Escape') {
    if (editando || editandoOrden) {
      editando = false;
      editandoOrden = false;
      borrador = null;
      pintar();
    } else {
      api.colapsar();
    }
    return;
  }
  if (escribiendo) return;
  if (e.key === 'r' && (e.metaKey || e.ctrlKey)) api.refrescar();
});

document.addEventListener('contextmenu', (e) => {
  if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault();
});
document.addEventListener('dragstart', (e) => e.preventDefault());

// El alto tambien cambia cuando algo se acomoda solo (texto que envuelve).
new ResizeObserver(() => avisarAlto()).observe(elFuentes);

api.alCambiarModo(({ modo, borde }) => {
  document.body.dataset.modo = modo;
  document.body.dataset.borde = borde;
  // La flecha siempre apunta hacia donde va a ir la ventana.
  $('btnMinimizar').textContent = borde === 'der' ? '›' : '‹';
  $('pestanaFlecha').textContent = borde === 'der' ? '‹' : '›';
  if (modo === 'panel') requestAnimationFrame(avisarAlto);
});

api.alTenerEstado((estado) => {
  ultimo = estado;
  // Mientras se escribe el mensaje no se repinta: rearmar el textarea en medio
  // de la edicion manda el cursor al final. Al cerrar el editor se pinta todo.
  if (editando) return;
  pintar();
});

api.pedirEstado().then((estado) => {
  ultimo = estado;
  abiertas = new Set(estado.abiertas || []);
  pintar();
});

// Los "hace X" envejecen solos aunque no lleguen datos nuevos. Se tocan solo
// los textos para no rearmar el panel mientras lo estas usando.
setInterval(() => {
  if (!ultimo.cargando) elActualizado.textContent = `actualizado ${hace(ultimo.ts)}`;
  elEtiqueta.textContent = etiquetaPildora(destacadoGeneral(ultimo.fuentes || []));
  for (const el of document.querySelectorAll('.fuente__hace[data-ts]')) {
    const ts = Number(el.dataset.ts);
    if (ts && !el.classList.contains('fuente__nota--alerta')) el.textContent = hace(ts);
  }
}, 10000);
