'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  shell,
  nativeImage,
  globalShortcut,
  powerMonitor,
} = require('electron');
const fs = require('fs');
const path = require('path');

const { fetchAll } = require('./sources');
const { fuenteManual } = require('./manual');
const { hayRemoto, leerRemoto, publicarRemoto } = require('./remoto');
const { MARGEN, BOTON, PESTANA, PANEL_MIN, PANEL_DEF } = require('./medidas');
const updater = require('./updater');

const INTERVALO_MS = 3 * 60 * 1000; // el pedido: refrescar cada 3 minutos

const ATAJOS_CANDIDATOS = [
  'CommandOrControl+Shift+D',
  'CommandOrControl+Alt+D',
  'CommandOrControl+Shift+P',
];

let win = null;
let tray = null;
let modo = 'boton'; // 'pestana' | 'boton' | 'panel'
let origenPanel = 'boton'; // a que estado vuelve el panel al cerrarse
let bordePestana = 'der'; // a que borde de la pantalla se guarda
let anclaBoton = null; // esquina superior izquierda del boton, en pantalla
let altoPanel = PANEL_DEF.height; // lo pide el contenido (ver '3p:alto')
let estado = { ts: 0, fuentes: [] };
let manualError = null; // ultimo fallo hablando con el endpoint compartido
let cargando = false;
let timer = null;
let atajoActivo = null;
let arrastre = null;
let redim = null;

// --------------------------------------------------------------------------
// Configuracion persistida
// --------------------------------------------------------------------------

const configPath = () => path.join(app.getPath('userData'), 'config.json');

let config = {};

function leerConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function guardarConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
  } catch (err) {
    console.error('No se pudo guardar la configuracion:', err.message);
  }
}

// --------------------------------------------------------------------------
// Geometria
// --------------------------------------------------------------------------

const areaDe = (pos, size = { width: 0, height: 0 }) =>
  screen.getDisplayNearestPoint({
    x: Math.round(pos.x + size.width / 2),
    y: Math.round(pos.y + size.height / 2),
  }).workArea;

/** Encierra la ventana dentro del area util de la pantalla mas cercana. */
function encajar(pos, size) {
  const area = areaDe(pos, size);
  return {
    x: Math.round(Math.min(Math.max(pos.x, area.x), area.x + area.width - size.width)),
    y: Math.round(Math.min(Math.max(pos.y, area.y), area.y + area.height - size.height)),
    width: size.width,
    height: size.height,
  };
}

function anchoPanel() {
  return Math.max(PANEL_MIN.width, Math.round((config.panel && config.panel.width) || PANEL_DEF.width));
}

/**
 * A que borde se va a guardar la ventana: al mas cercano. Se recalcula siempre
 * (no solo al minimizar) porque la flecha del boton tiene que apuntar bien
 * desde el arranque y despues de cada arrastre.
 */
function calcularBorde() {
  const area = areaDe(anclaBoton, BOTON);
  const centro = anclaBoton.x + BOTON.width / 2;
  bordePestana = centro > area.x + area.width / 2 ? 'der' : 'izq';
}

/** La pestaña se pega al borde vertical mas cercano, a la altura del boton. */
function boundsPestana() {
  const area = areaDe(anclaBoton, BOTON);
  const x = bordePestana === 'der' ? area.x + area.width - PESTANA.width : area.x;
  const y = Math.min(
    Math.max(anclaBoton.y, area.y),
    area.y + area.height - PESTANA.height
  );
  return { x: Math.round(x), y: Math.round(y), ...PESTANA };
}

function boundsPara(destino) {
  if (destino === 'pestana') return boundsPestana();
  if (destino === 'boton') return encajar(anclaBoton, BOTON);

  const area = areaDe(anclaBoton, BOTON);
  const ancho = anchoPanel();
  const alto = Math.min(Math.max(altoPanel, PANEL_MIN.height), area.height);
  // El panel crece hacia el centro de la pantalla y deja quieto el lado del
  // borde: asi la pildora (que pasa a ser la cabecera) y su boton de guardar
  // quedan en las mismas coordenadas abierto y cerrado.
  const x = bordePestana === 'der' ? anclaBoton.x + BOTON.width - ancho : anclaBoton.x;
  return encajar({ x, y: anclaBoton.y }, { width: ancho, height: alto });
}

function posicionInicial() {
  if (config.pos && Number.isFinite(config.pos.x)) return config.pos;
  const area = screen.getPrimaryDisplay().workArea;
  return { x: area.x + area.width - BOTON.width - 24, y: area.y + 24 };
}

/**
 * El ancla es siempre la esquina del boton: el panel se abre desde ahi y se
 * corre solo si no entra en pantalla, asi el boton vuelve a su lugar exacto
 * al colapsar (sin ir derivando de a poco con cada apertura).
 */
function aplicarModo(nuevoModo) {
  // Se recuerda de donde vino el panel: si estaba guardado en el borde, al
  // cerrarlo vuelve al borde y no a la mitad de la pantalla.
  if (nuevoModo !== 'panel') origenPanel = nuevoModo;
  modo = nuevoModo;
  calcularBorde();
  const bounds = boundsPara(modo);
  win.setMinimumSize(bounds.width, bounds.height);
  win.setBounds(bounds, false);
  win.webContents.send('3p:modo', { modo, borde: bordePestana });
  refrescarBandeja();
}

function alternarPanel(forzar) {
  if (!win) return;
  const abrir = forzar === undefined ? modo !== 'panel' : forzar;
  if (!win.isVisible()) win.show();
  aplicarModo(abrir ? 'panel' : origenPanel);
  if (abrir) {
    win.focus();
    // Al abrir, si el dato quedo viejo se pide de nuevo sin esperar al ciclo.
    if (Date.now() - estado.ts > 60 * 1000) actualizar();
  }
}

// --------------------------------------------------------------------------
// Datos
// --------------------------------------------------------------------------

/** Orden por defecto; el de arriba es el que se ve con el panel cerrado. */
const ORDEN_DEF = ['manual', 'dolarhoy', 'infobae', 'bna'];

function ordenarFuentes(fuentes) {
  const orden = Array.isArray(config.orden) && config.orden.length ? config.orden : ORDEN_DEF;
  const peso = (id) => {
    const i = orden.indexOf(id);
    return i === -1 ? orden.length : i; // una fuente nueva cae al final
  };
  return [...fuentes].sort((a, b) => peso(a.id) - peso(b.id));
}

/**
 * config.manual es la copia local de lo ultimo que se leyo del endpoint
 * compartido, no algo propio de esta PC: sirve para arrancar mostrando el
 * mensaje del dia sin esperar a la red, y para no quedarse en blanco si el
 * endpoint no contesta.
 */
function componer() {
  const manual = fuenteManual(config.manual);
  const compartida = {
    ...manual,
    tsCambio: manual.ts,
    compartido: hayRemoto(),
    autor: (config.manual && config.manual.autor) || null,
    error: manualError,
    // Con mensaje guardado y el endpoint caido se muestra el ultimo bueno
    // marcado en rojo, igual que las otras fuentes.
    viejo: Boolean(manualError && manual.ts),
  };
  return {
    ts: estado.ts,
    cargando,
    fuentes: ordenarFuentes([compartida, ...estado.fuentes]),
    abiertas: config.abiertas || [],
  };
}

function emitir() {
  if (win && !win.isDestroyed()) win.webContents.send('3p:estado', componer());
  if (tray) tray.setToolTip(textoBandeja());
}

/**
 * Lo mismo que muestra la pildora, pero en el tooltip de la bandeja: en
 * Windows alcanza con posar el mouse en el icono para ver el precio.
 */
function textoBandeja() {
  const fmt = (n) => (n == null ? null : n.toLocaleString('es-AR'));
  for (const fuente of componer().fuentes) {
    const item =
      fuente.items.find((i) => i.nombre === fuente.predeterminado) || fuente.items[0];
    if (!item || (item.venta == null && item.compra == null)) continue;
    const compra = item.txtCompra || fmt(item.compra);
    const venta = item.txtVenta || fmt(item.venta);
    const precio = compra && venta ? `${compra} / ${venta}` : venta || compra;
    return `3P — ${item.nombre} ${precio} (${fuente.titulo})`;
  }
  return '3P — cotizacion del dolar';
}

/**
 * De cuando es el precio (no de cuando lo leimos):
 *   1. la hora que publica la propia pagina, si la trae (DolarHoy y BNA);
 *   2. si no, la ultima vez que los valores cambiaron de verdad.
 * Infobae no publica hora, asi que va por el camino 2: el primer arranque
 * marca "recién" y a partir de ahi el dato es real.
 */
function cuandoCambio(previa, nueva) {
  if (nueva.publicado) return nueva.publicado;
  const igual =
    previa && JSON.stringify(previa.items) === JSON.stringify(nueva.items);
  return igual && previa.tsCambio ? previa.tsCambio : Date.now();
}

/**
 * Mezcla lo recien leido con lo anterior: si una fuente falla se sigue
 * mostrando su ultimo valor bueno, marcado como viejo, en vez de un hueco.
 */
function fusionar(previas, nuevas) {
  return nuevas.map((nueva) => {
    const previa = previas.find((p) => p.id === nueva.id);
    if (nueva.ok) return { ...nueva, viejo: false, tsCambio: cuandoCambio(previa, nueva) };
    if (!previa || !previa.items.length) return { ...nueva, viejo: false };
    return { ...previa, ok: false, error: nueva.error, viejo: true };
  });
}

async function actualizarFuentes() {
  try {
    const fresco = await fetchAll();
    estado = { ts: fresco.ts, fuentes: fusionar(estado.fuentes, fresco.fuentes) };
  } catch (err) {
    console.error('Fallo la actualizacion:', err);
  }
}

/**
 * Relee el mensaje compartido y lo deja cacheado para el proximo arranque. El
 * archivo se toca solo si de verdad cambio, porque esto corre cada 3 minutos.
 */
async function actualizarManual() {
  if (!hayRemoto()) return;
  try {
    const doc = await leerRemoto();
    manualError = null;
    if (JSON.stringify(config.manual || null) !== JSON.stringify(doc)) {
      config.manual = doc;
      guardarConfig();
    }
  } catch (err) {
    manualError = err.name === 'AbortError' ? 'sin respuesta' : err.message;
    console.error('Fallo el mensaje compartido:', err.message);
  }
}

/** Las dos mitades van en paralelo: que una falle no tapa a la otra. */
async function actualizar() {
  if (cargando) return;
  cargando = true;
  emitir();
  await Promise.all([actualizarFuentes(), actualizarManual()]);
  cargando = false;
  emitir();
}

// --------------------------------------------------------------------------
// Ventana
// --------------------------------------------------------------------------

function crearVentana() {
  anclaBoton = posicionInicial();
  calcularBorde();

  win = new BrowserWindow({
    ...encajar(anclaBoton, BOTON),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    win.webContents.send('3p:modo', { modo, borde: bordePestana });
    emitir();
  });

  win.on('closed', () => {
    win = null;
  });
}

// --------------------------------------------------------------------------
// Bandeja / menu bar
// --------------------------------------------------------------------------

function iconoBandeja() {
  // En Windows no existe el modo "template" (el icono se dibuja tal cual), asi
  // que va el logo con su fondo oscuro: el glifo negro del template desaparece
  // en la barra de tareas, que por defecto es oscura.
  const archivo = process.platform === 'win32' ? 'trayWin.png' : 'trayTemplate.png';
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', archivo));
  if (img.isEmpty()) return nativeImage.createEmpty();
  if (process.platform === 'darwin') img.setTemplateImage(true);
  return img;
}

function menuBandeja() {
  return Menu.buildFromTemplate([
    { label: modo === 'panel' ? 'Cerrar panel' : 'Abrir panel', click: () => alternarPanel() },
    {
      label: modo === 'pestana' ? 'Sacar de la pestaña' : 'Guardar en la pestaña',
      click: () => aplicarModo(modo === 'pestana' ? 'boton' : 'pestana'),
    },
    { type: 'separator' },
    { label: 'Actualizar ahora', click: actualizar },
    { label: `Atajo: ${atajoActivo || 'sin registrar'}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Iniciar con el sistema',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, openAsHidden: true }),
    },
    { type: 'separator' },
    ...updater.itemsMenu(),
    { type: 'separator' },
    { label: 'Salir de 3P', click: () => app.quit() },
  ]);
}

function refrescarBandeja() {
  if (tray) tray.setContextMenu(menuBandeja());
}

function crearBandeja() {
  tray = new Tray(iconoBandeja());
  tray.setToolTip('3P — cotizacion del dolar');
  refrescarBandeja();
  tray.on('click', () => alternarPanel());
}

// --------------------------------------------------------------------------
// Atajo global
// --------------------------------------------------------------------------

function registrarAtajo() {
  const candidatos = config.atajo ? [config.atajo, ...ATAJOS_CANDIDATOS] : ATAJOS_CANDIDATOS;
  for (const combo of candidatos) {
    try {
      if (globalShortcut.register(combo, () => alternarPanel())) {
        atajoActivo = combo;
        return;
      }
    } catch {
      // combinacion invalida en este sistema: se prueba la siguiente
    }
  }
  console.warn('No se pudo registrar ningun atajo global.');
}

// --------------------------------------------------------------------------
// IPC
// --------------------------------------------------------------------------

function registrarIpc() {
  ipcMain.handle('3p:pedir-estado', () => ({
    ...componer(),
    modo,
    borde: bordePestana,
    atajo: atajoActivo,
  }));

  ipcMain.on('3p:alternar', () => alternarPanel());
  ipcMain.on('3p:colapsar', () => alternarPanel(false));
  ipcMain.on('3p:minimizar', () => aplicarModo('pestana'));
  ipcMain.on('3p:restaurar', () => aplicarModo('boton'));
  ipcMain.on('3p:refrescar', () => actualizar());
  ipcMain.on('3p:salir', () => app.quit());
  ipcMain.on('3p:abrir-url', (_e, url) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) shell.openExternal(url);
  });

  // El panel se estira segun lo que tenga adentro: el renderer avisa cuanto
  // mide y aca se acomoda la ventana (topeada al alto de la pantalla).
  ipcMain.on('3p:alto', (_e, alto) => {
    const pedido = Math.round(alto) + MARGEN * 2;
    if (!win || modo !== 'panel' || !Number.isFinite(pedido)) return;
    if (Math.abs(pedido - altoPanel) < 2) return;
    altoPanel = pedido;
    const bounds = boundsPara('panel');
    win.setMinimumSize(bounds.width, bounds.height);
    win.setBounds(bounds, false);
  });

  ipcMain.on('3p:secciones', (_e, abiertas) => {
    config.abiertas = Array.isArray(abiertas) ? abiertas : [];
    guardarConfig();
  });

  ipcMain.on('3p:orden', (_e, orden) => {
    if (!Array.isArray(orden) || !orden.length) return;
    config.orden = orden.filter((id) => typeof id === 'string');
    guardarConfig();
    emitir();
  });

  // Publicar es para todo el grupo, asi que puede fallar: el renderer espera
  // la respuesta y deja el editor abierto con el texto si no salio.
  ipcMain.handle('3p:guardar-manual', async (_e, datos) => {
    const doc = {
      texto: String((datos && datos.texto) || ''),
      titulo: String((datos && datos.titulo) || '3P').slice(0, 24) || '3P',
      ts: Date.now(),
    };

    if (!hayRemoto()) {
      config.manual = doc;
      guardarConfig();
      emitir();
      return { ok: true };
    }

    try {
      // Se guarda lo que devuelve el servidor y no lo que mandamos: la hora la
      // pone el, para que el "publicado hace X" sea igual en todas las PCs.
      config.manual = await publicarRemoto(doc);
      manualError = null;
      guardarConfig();
      emitir();
      return { ok: true };
    } catch (err) {
      manualError = err.name === 'AbortError' ? 'sin respuesta' : err.message;
      emitir();
      return { ok: false, error: manualError };
    }
  });

  // Arrastre: el renderer manda coordenadas de pantalla del puntero y aca se
  // mueve la ventana por diferencia contra donde empezo.
  ipcMain.on('3p:mover-inicio', (_e, p) => {
    if (!win) return;
    const b = win.getBounds();
    arrastre = {
      cursor: p,
      win: { x: b.x, y: b.y },
      size: { width: b.width, height: b.height },
      ancla: { ...anclaBoton },
    };
  });
  ipcMain.on('3p:mover', (_e, p) => {
    if (!arrastre || !win) return;
    const dx = p.x - arrastre.cursor.x;
    const dy = p.y - arrastre.cursor.y;
    // El tamaño queda congelado al empezar el arrastre y se reimpone entero en
    // cada paso: en Windows con escala != 100%, releerlo con getBounds() y
    // mover con setPosition acumula el redondeo fisico<->DIP y la ventana
    // crece sola mientras el boton este apretado.
    const size = arrastre.size;

    // Guardada en el borde solo se sube y se baja: el costado queda fijo.
    if (modo === 'pestana') {
      const pos = { x: arrastre.win.x, y: arrastre.win.y + dy };
      const area = areaDe(pos, size);
      const y = Math.min(Math.max(pos.y, area.y), area.y + area.height - size.height);
      win.setBounds({ x: arrastre.win.x, y: Math.round(y), ...size }, false);
      anclaBoton = { x: arrastre.ancla.x, y: arrastre.ancla.y + dy };
      return;
    }

    const destino = encajar({ x: arrastre.win.x + dx, y: arrastre.win.y + dy }, size);
    win.setBounds(destino, false);
    anclaBoton = { x: arrastre.ancla.x + dx, y: arrastre.ancla.y + dy };
  });
  ipcMain.on('3p:mover-fin', () => {
    if (!arrastre) return;
    arrastre = null;
    anclaBoton = encajar(anclaBoton, BOTON); // que no reviva fuera de pantalla
    config.pos = { x: anclaBoton.x, y: anclaBoton.y };
    guardarConfig();
    // Si cruzo el medio de la pantalla, la flecha ahora apunta para el otro lado.
    calcularBorde();
    win.webContents.send('3p:modo', { modo, borde: bordePestana });
  });

  // La manija solo cambia el ANCHO: el alto lo manda el contenido.
  ipcMain.on('3p:redim-inicio', (_e, p) => {
    if (!win) return;
    redim = { cursor: p, bounds: win.getBounds() };
  });
  ipcMain.on('3p:redim', (_e, p) => {
    if (!redim || !win) return;
    // Bounds congelados al agarrar la manija, por el mismo redondeo DIP que en
    // 3p:mover: el alto releido en cada evento tambien deriva.
    const b = redim.bounds;
    const area = areaDe(b, b);
    const width = Math.min(
      Math.max(b.width + (p.x - redim.cursor.x), PANEL_MIN.width),
      area.x + area.width - b.x
    );
    config.panel = { width: Math.round(width) };
    win.setMinimumSize(Math.round(width), b.height);
    win.setBounds({ ...b, width: Math.round(width) }, false);
  });
  ipcMain.on('3p:redim-fin', () => {
    if (!redim) return;
    redim = null;
    guardarConfig();
  });
}

// --------------------------------------------------------------------------

// Una sola instancia: si ya hay una corriendo, se abre su panel y listo.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => alternarPanel(true));

  app.whenReady().then(() => {
    config = leerConfig();
    if (process.platform === 'darwin' && app.dock) app.dock.hide();

    registrarIpc();
    crearVentana();
    crearBandeja();
    registrarAtajo();
    refrescarBandeja();
    updater.iniciar(refrescarBandeja);

    actualizar();
    timer = setInterval(actualizar, INTERVALO_MS);

    // Al volver de una suspension (o desbloquear la pantalla) el precio quedo
    // viejo: se refresca de una en vez de esperar al proximo ciclo.
    const despertar = () => {
      if (Date.now() - estado.ts > 60 * 1000) actualizar();
    };
    powerMonitor.on('resume', despertar);
    powerMonitor.on('unlock-screen', despertar);

    // Si cambia la geometria de pantallas (se desenchufa un monitor, cambia la
    // resolucion), que la ventana no quede varada fuera de la vista.
    const reencajar = () => {
      if (!win || arrastre || redim) return;
      anclaBoton = encajar(anclaBoton, BOTON);
      aplicarModo(modo);
    };
    screen.on('display-removed', reencajar);
    screen.on('display-metrics-changed', reencajar);
  });

  app.on('window-all-closed', () => {
    // El widget vive en la bandeja: cerrar la ventana no cierra la app.
  });

  app.on('activate', () => {
    if (!win) crearVentana();
    else win.show();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (timer) clearInterval(timer);
    updater.detener();
  });
}
