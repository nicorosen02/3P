'use strict';

/**
 * Escribe src/remoto.json con la direccion del endpoint compartido y la clave
 * del grupo, tomadas de las variables de entorno. Lo corre el workflow justo
 * antes de compilar: asi el dato entra en el instalador sin quedar escrito en
 * el codigo, que es publico.
 *
 * Sin TRESP_API no escribe nada, y la app funciona con el mensaje guardado
 * localmente (que es lo que pasa al clonar el repo y hacer `npm start`).
 */

const fs = require('fs');
const path = require('path');

const api = String(process.env.TRESP_API || '').trim().replace(/\/+$/, '');
const token = String(process.env.TRESP_TOKEN || '').trim();
const destino = path.join(__dirname, '..', 'src', 'remoto.json');

if (!api) {
  console.log('Sin TRESP_API: el build queda con el mensaje local, no compartido.');
  process.exit(0);
}

if (!token) {
  // Se puede compilar igual, pero conviene saberlo antes de repartir el .exe.
  console.warn('Ojo: hay TRESP_API pero no TRESP_TOKEN. Se va a poder leer el mensaje pero no publicarlo.');
}

fs.writeFileSync(destino, `${JSON.stringify({ api, token }, null, 2)}\n`);
console.log(`remoto.json escrito apuntando a ${api}`);
