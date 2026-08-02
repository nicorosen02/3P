'use strict';

/**
 * Banco de pruebas visual: abre la interfaz con datos reales y guarda un PNG
 * de cada estado, sin depender de permisos de captura de pantalla del sistema.
 *
 *   npx electron scripts/captura.js [carpeta-destino]
 *
 * Sirve para revisar el layout despues de tocar el CSS.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const { fetchAll } = require('../src/sources');
const { fuenteManual } = require('../src/manual');
const { MARGEN, BOTON, PESTANA, PANEL_DEF } = require('../src/medidas');

const destino = process.argv[2] || path.join(__dirname, '..', 'capturas');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Mensaje de ejemplo, del estilo que llega por WhatsApp.
const MENSAJE = [
  'Buen dia',
  '1550/1555 usd.',
  '1.20/1.2125 euros chicos.',
  '1.17/1.185 euro de 500.',
  '5.20/5.05 real.',
  '',
  'Tomo cara chica y billetes manchados al 1%. (no deteriorados)',
].join('\n');

let win;

async function guardar(nombre) {
  await esperar(320);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(destino, `${nombre}.png`), img.toPNG());
  console.log(`  ${nombre}.png`);
}

/** Reproduce lo que hace el proceso principal al estirar el panel. */
async function ajustarAlPanel() {
  const alto = await win.webContents.executeJavaScript(`(() => {
    const cab = document.querySelector('.boton');
    const pie = document.querySelector('.panel__pie');
    let cuerpo = 0;
    for (const hijo of document.getElementById('fuentes').children) {
      cuerpo += hijo.getBoundingClientRect().height;
    }
    return cab.offsetHeight + cuerpo + pie.offsetHeight + 2;
  })()`);
  win.setBounds({ width: PANEL_DEF.width, height: Math.round(alto) + MARGEN * 2 });
}

async function modo(nombre, borde = 'der') {
  await win.webContents.executeJavaScript(
    `window.__3p.modo(${JSON.stringify({ modo: nombre, borde })})`
  );
}

app.whenReady().then(async () => {
  fs.mkdirSync(destino, { recursive: true });

  console.log('Leyendo cotizaciones reales...');
  const leido = await fetchAll();
  const caidas = leido.fuentes.filter((f) => !f.ok);
  if (caidas.length) console.log('  ojo, fuentes caidas:', caidas.map((f) => f.id).join(', '));

  // Igual que en el proceso principal: de cuando es el precio, no de cuando lo
  // leimos (ver cuandoCambio en src/main.js).
  const manual = fuenteManual({ texto: MENSAJE, titulo: '3P', ts: Date.now() });
  const estado = {
    ts: leido.ts,
    cargando: false,
    fuentes: [
      { ...manual, tsCambio: manual.ts },
      ...leido.fuentes.map((f) => ({ ...f, tsCambio: f.publicado || f.ts })),
    ],
    abiertas: [],
  };

  win = new BrowserWindow({
    ...BOTON,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'captura-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'index.html'));
  await win.webContents.executeJavaScript(`window.__3p.estado(${JSON.stringify(estado)})`);
  console.log('Guardando:');

  await modo('boton');
  await guardar('boton');

  win.setBounds(PESTANA);
  await modo('pestana');
  await guardar('pestana');

  // Panel con todo plegado: una linea por fuente.
  win.setBounds(PANEL_DEF);
  await modo('panel');
  await ajustarAlPanel();
  await guardar('panel-plegado');

  // Y con cada fuente abierta, clickeando de verdad el encabezado.
  const clic = (i) =>
    win.webContents.executeJavaScript(
      `document.querySelectorAll('.fuente__cab')[${i}].click()`
    );
  const ids = ['manual', 'dolarhoy', 'infobae', 'bna'];
  for (let i = 0; i < ids.length; i++) {
    await clic(i);
    await ajustarAlPanel();
    await guardar(`panel-${ids[i]}`);
    await clic(i); // se pliega antes de pasar a la siguiente
  }

  // El editor del mensaje que se carga a mano.
  await clic(0);
  await win.webContents.executeJavaScript(`document.querySelector('.manual__editar').click()`);
  await ajustarAlPanel();
  await guardar('panel-manual-editor');
  await win.webContents.executeJavaScript(`document.querySelectorAll('.editor__acciones button')[0].click()`);
  await clic(0);

  // El editor del orden de las fuentes.
  await win.webContents.executeJavaScript(`document.getElementById('btnEditarOrden').click()`);
  await ajustarAlPanel();
  await guardar('panel-orden');

  // Con otra fuente arriba, la pildora tiene que tomar SU logo y SU precio.
  const reordenado = {
    ...estado,
    fuentes: [
      estado.fuentes.find((f) => f.id === 'infobae'),
      ...estado.fuentes.filter((f) => f.id !== 'infobae'),
    ],
  };
  await win.webContents.executeJavaScript(`window.__3p.modo({modo:'boton',borde:'der'})`);
  win.setBounds(BOTON);
  await win.webContents.executeJavaScript(`window.__3p.estado(${JSON.stringify(reordenado)})`);
  await guardar('boton-con-infobae-primero');

  app.quit();
});
