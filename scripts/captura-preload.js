'use strict';

/**
 * Preload de mentira para el banco de pruebas: reemplaza al IPC real para
 * poder fotografiar la interfaz sin levantar la app entera.
 * Ver scripts/captura.js.
 */

const { contextBridge } = require('electron');

let cbEstado = () => {};
let cbModo = () => {};
let estado = { ts: 0, fuentes: [], cargando: false, abiertas: [] };

const nada = () => {};

contextBridge.exposeInMainWorld('tresP', {
  pedirEstado: async () => estado,
  alTenerEstado: (cb) => {
    cbEstado = cb;
  },
  alCambiarModo: (cb) => {
    cbModo = cb;
  },
  alternar: nada,
  colapsar: nada,
  minimizar: nada,
  restaurar: nada,
  refrescar: nada,
  salir: nada,
  abrirUrl: nada,
  alto: nada,
  secciones: nada,
  orden: nada,
  guardarManual: nada,
  moverInicio: nada,
  mover: nada,
  moverFin: nada,
  redimInicio: nada,
  redim: nada,
  redimFin: nada,
});

contextBridge.exposeInMainWorld('__3p', {
  estado: (e) => {
    estado = e;
    cbEstado(e);
  },
  modo: (info) => cbModo(info),
});
