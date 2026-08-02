'use strict';

/**
 * Actualizacion automatica contra los Releases de GitHub.
 *
 * La idea es que el que instalo 3P no tenga que enterarse de nada: la version
 * nueva se baja sola en segundo plano y se aplica al reiniciar la app. El menu
 * de la bandeja es la unica superficie, y solo para mirar en que anda.
 *
 * Dos limites que conviene tener presentes:
 *
 *   - Sin empaquetar (`npm start`) no hay instalador que reemplazar, asi que
 *     esto queda apagado en desarrollo.
 *   - En macOS electron-updater exige que la app este FIRMADA con un certificado
 *     de Apple; sin eso falla al verificar y tira error en cada chequeo. Como
 *     hoy no hay firma, se limita a Windows a proposito (ver README).
 */

const { app } = require('electron');

// Cada cuanto se vuelve a preguntar, despues del chequeo de arranque.
const CADA_MS = 6 * 60 * 60 * 1000;
// Un rato de aire al inicio: primero que levante el widget y traiga cotizaciones.
const DEMORA_MS = 15 * 1000;

// 'apagado' | 'inactivo' | 'buscando' | 'al-dia' | 'bajando' | 'listo' | 'error'
let fase = 'apagado';
let version = null; // la version nueva, cuando hay
let porcentaje = 0;
let motivo = ''; // texto del error, si hubo
let avisar = () => {};
let updater = null;
let timer = null;

function marcar(nueva, extra = {}) {
  fase = nueva;
  if ('version' in extra) version = extra.version;
  if ('porcentaje' in extra) porcentaje = extra.porcentaje;
  if ('motivo' in extra) motivo = extra.motivo;
  avisar();
}

function cargar() {
  if (updater) return updater;
  try {
    updater = require('electron-updater').autoUpdater;
  } catch (err) {
    marcar('error', { motivo: 'falta electron-updater' });
    console.error('No se pudo cargar electron-updater:', err.message);
    return null;
  }

  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;

  updater.on('checking-for-update', () => marcar('buscando'));
  updater.on('update-not-available', () => marcar('al-dia'));
  updater.on('update-available', (info) =>
    marcar('bajando', { version: info && info.version, porcentaje: 0 })
  );
  updater.on('download-progress', (p) =>
    marcar('bajando', { porcentaje: Math.round((p && p.percent) || 0) })
  );
  updater.on('update-downloaded', (info) =>
    marcar('listo', { version: info && info.version })
  );
  updater.on('error', (err) => {
    // Que no haya internet no es una falla de la app: se anota y se reintenta
    // en el proximo ciclo.
    marcar('error', { motivo: (err && err.message) || 'error desconocido' });
    console.error('Fallo el chequeo de actualizaciones:', err);
  });

  return updater;
}

/** True si en esta maquina tiene sentido buscar actualizaciones. */
function habilitado() {
  return app.isPackaged && process.platform === 'win32';
}

function buscar() {
  if (!habilitado()) return;
  // Ya se bajo una: no hay nada mejor que hacer hasta que reinicie.
  if (fase === 'listo' || fase === 'bajando') return;
  const up = cargar();
  if (up) up.checkForUpdates().catch(() => {}); // el evento 'error' ya avisa
}

/**
 * Arranca el ciclo. `alCambiar` se llama cada vez que cambia el estado, para
 * que el menu de la bandeja se redibuje.
 */
function iniciar(alCambiar) {
  if (typeof alCambiar === 'function') avisar = alCambiar;
  if (!habilitado()) {
    fase = 'apagado';
    return;
  }
  fase = 'inactivo';
  setTimeout(buscar, DEMORA_MS);
  timer = setInterval(buscar, CADA_MS);
}

function detener() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Cierra la app y corre el instalador que ya se bajo. */
function instalar() {
  if (fase !== 'listo' || !updater) return;
  detener();
  updater.quitAndInstall();
}

/**
 * Los renglones que van al menu de la bandeja. Siempre muestra la version
 * instalada; el resto depende de en que ande el chequeo.
 */
function itemsMenu() {
  const items = [{ label: `3P ${app.getVersion()}`, enabled: false }];

  if (fase === 'apagado') return items;

  if (fase === 'listo') {
    items.push({
      label: `Reiniciar e instalar ${version || 'la version nueva'}`,
      click: instalar,
    });
    return items;
  }

  const etiqueta = {
    buscando: 'Buscando actualizaciones...',
    bajando: `Bajando ${version || 'actualizacion'} (${porcentaje}%)`,
    'al-dia': 'Estas al dia',
    error: `Sin poder chequear (${motivo})`,
    inactivo: 'Buscar actualizaciones',
  }[fase];

  // Mientras esta trabajando el renglon es solo informativo; si no, es el boton
  // para forzar el chequeo a mano.
  const trabajando = fase === 'buscando' || fase === 'bajando';
  items.push(trabajando ? { label: etiqueta, enabled: false } : { label: etiqueta, click: buscar });
  return items;
}

module.exports = { iniciar, detener, buscar, instalar, itemsMenu };
