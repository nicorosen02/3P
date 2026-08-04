'use strict';

/**
 * El mensaje de 3P es compartido: no vive en cada PC sino en un endpoint
 * propio (ver el repo 3p-api). Todas las copias leen el mismo documento y
 * cualquiera del grupo puede reemplazarlo; gana el ultimo que guarda.
 *
 * La direccion y la clave del grupo se inyectan al compilar, desde los
 * secretos del repo (ver .github/workflows/release.yml): no estan en el
 * codigo, que es publico. Sin nada configurado -- por ejemplo corriendo
 * `npm start` de una copia recien clonada -- la app sigue andando con el
 * mensaje guardado localmente, como antes.
 */

const os = require('os');

const TIMEOUT_MS = 8000;

/**
 * remoto.json lo genera el build a partir de los secretos. No esta en git y en
 * desarrollo no existe, asi que su ausencia es normal y no un error.
 */
function configArchivo() {
  try {
    return require('./remoto.json');
  } catch {
    return {};
  }
}

const cfg = configArchivo();
const API = String(process.env.TRESP_API || cfg.api || '').replace(/\/+$/, '');
const CLAVE = String(process.env.TRESP_TOKEN || cfg.token || '');

/** Sin direccion configurada la app trabaja sola, con su copia local. */
const hayRemoto = () => Boolean(API);

/** Se manda para que en el panel se vea quien publico el mensaje del dia. */
function autor() {
  try {
    return (os.userInfo().username || os.hostname() || '').slice(0, 40) || null;
  } catch {
    return null;
  }
}

async function pedir(metodo, cuerpo) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}/api/mensaje`, {
      method: metodo,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(CLAVE ? { Authorization: `Bearer ${CLAVE}` } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** El mensaje que estan viendo todos. */
function leerRemoto() {
  return pedir('GET');
}

/** Lo reemplaza para todo el grupo y devuelve como quedo guardado. */
function publicarRemoto({ titulo, texto }) {
  return pedir('POST', { titulo, texto, autor: autor() });
}

module.exports = { hayRemoto, leerRemoto, publicarRemoto };
