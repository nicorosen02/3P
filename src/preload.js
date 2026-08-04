'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/** Superficie minima expuesta al renderer (contextIsolation activo). */
contextBridge.exposeInMainWorld('tresP', {
  pedirEstado: () => ipcRenderer.invoke('3p:pedir-estado'),
  alTenerEstado: (cb) => ipcRenderer.on('3p:estado', (_e, estado) => cb(estado)),
  alCambiarModo: (cb) => ipcRenderer.on('3p:modo', (_e, info) => cb(info)),

  alternar: () => ipcRenderer.send('3p:alternar'),
  colapsar: () => ipcRenderer.send('3p:colapsar'),
  minimizar: () => ipcRenderer.send('3p:minimizar'),
  restaurar: () => ipcRenderer.send('3p:restaurar'),
  refrescar: () => ipcRenderer.send('3p:refrescar'),
  salir: () => ipcRenderer.send('3p:salir'),
  abrirUrl: (url) => ipcRenderer.send('3p:abrir-url', url),

  alto: (px) => ipcRenderer.send('3p:alto', px),
  secciones: (abiertas) => ipcRenderer.send('3p:secciones', abiertas),
  orden: (ids) => ipcRenderer.send('3p:orden', ids),
  // Devuelve promesa: publicar sale a la red y puede fallar.
  guardarManual: (datos) => ipcRenderer.invoke('3p:guardar-manual', datos),

  moverInicio: (p) => ipcRenderer.send('3p:mover-inicio', p),
  mover: (p) => ipcRenderer.send('3p:mover', p),
  moverFin: () => ipcRenderer.send('3p:mover-fin'),

  redimInicio: (p) => ipcRenderer.send('3p:redim-inicio', p),
  redim: (p) => ipcRenderer.send('3p:redim', p),
  redimFin: () => ipcRenderer.send('3p:redim-fin'),
});
