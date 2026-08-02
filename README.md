# 3P — el dólar siempre a la vista

Widget flotante que se queda en primer plano sobre cualquier ventana y muestra
la cotización del dólar de **DolarHoy**, **Infobae** y el **Banco Nación**,
actualizada cada 3 minutos, más una cuarta fuente que cargás a mano.

Tiene tres estados:

1. **Pestaña** — una lengüeta pegada al borde de la pantalla, como en el
   celular. Se arrastra para subirla y bajarla; un clic la vuelve a abrir.
2. **Botón** — la pastilla con las dos puntas del blue. Se agarra y se mueve
   libremente; el botoncito de la izquierda lo manda a la pestaña.
3. **Panel** — una fila por fuente, con el logo del sitio y su dólar de
   referencia. Al clickear una fila se despliegan las demás cotizaciones de ese
   lugar.

La píldora **no se mueve al abrir**: pasa a ser la cabecera del panel, en el
mismo lugar de la pantalla, y el panel crece hacia el centro dejando quieto el
lado del borde. Así el mismo clic abre y cierra sin mover el mouse, y el botón
de guardar queda siempre en las mismas coordenadas.

## Uso

```bash
npm install     # una sola vez
npm start
```

No aparece en el Dock: vive en la barra de menú, en el ícono **3P**. Desde ahí
se abre el panel, se fuerza una actualización, se activa el inicio automático
con el sistema y se sale.

| Acción | Cómo |
| --- | --- |
| Mover | Arrastrar la píldora (abierta o cerrada) |
| Abrir / cerrar el panel | Clic en la píldora — el mismo punto para las dos cosas — `⌘⇧D`, o el ícono de la barra de menú |
| Cerrar el panel | Otro clic en la píldora, o `Esc` |
| Guardar en el borde | El botoncito `›` del botón, o "Al borde" en el panel |
| Subir y bajar la lengüeta | Arrastrarla |
| Sacarlo del borde | Clic en la lengüeta |
| Desplegar una fuente | Clic en su fila |
| Ensanchar el panel | Arrastrar la manija de la esquina (el alto lo pone el contenido) |
| Actualizar ya | `⌘R`, el `↻` del panel, o el menú de la barra |
| Salir | Solo desde el menú de la barra (`3P` → "Salir de 3P") |

La posición, el ancho del panel, qué secciones quedaron abiertas y el mensaje
cargado a mano se guardan en `~/Library/Application Support/3P/config.json`
(en Windows, `%APPDATA%\3P`). Si `⌘⇧D` ya está tomado por otra app, 3P prueba
`⌘⌥D` y después `⌘⇧P`; el atajo que quedó activo se lee abajo en el panel y en
el menú de la barra.

## Las fuentes

De arriba hacia abajo en el panel:

| Fuente | Página | Qué trae |
| --- | --- | --- |
| 3P | — | El mensaje del día, cargado a mano |
| DolarHoy | `dolarhoy.com` | Blue, oficial, mayorista, MEP, CCL, cripto (USDC) y tarjeta |
| Infobae | `infobae.com/economia/divisas/dolar-hoy/` | Blue (Dólar Libre), oficial, mayorista, MEP, CCL y tarjeta |
| BNA | `bna.com.ar/Empresas` | Cuadro oficial: dólar, euro y real (billetes) + dólar divisa |

Las cuatro traen **compra y venta**. El orden se cambia desde "Editar", abajo
en el panel, y **el primero es el que se ve con el panel cerrado**.

Cada fila dice de cuándo es ese precio, que no es lo mismo que cuándo lo
leímos nosotros: DolarHoy, Infobae y el BNA publican su propia hora y se usa
esa. Si alguna dejara de publicarla, se deduce mirando cuándo cambian los
valores.

Los logos de `assets/logos/` son los favicons de cada sitio, bajados una sola
vez y guardados con la app (no se piden a la red en cada arranque).

Tres detalles de las páginas:

- **De Infobae hay que leer los recuadros de "OTRAS MONEDAS"**, no el
  encabezado. El encabezado publica un solo valor por dólar y a veces no
  coincide con el recuadro (el MEP, por ejemplo). Los recuadros los dibuja
  JavaScript, pero los datos vienen servidos en el HTML, dentro del JSON de
  cada `<currencies-chart>`: ahí están `buyValue`, `sellValue` y la hora exacta
  de esa cotización. "Dólar Libre" es el blue.

- Del Banco Nación se usa la página de **Empresas** y no la de Personas: las dos
  publican la misma tabla oficial, pero Personas está detrás de un desafío
  JavaScript anti-bot que devuelve una página vacía a cualquier lector que no sea
  un navegador completo. Igual queda como alternativa si Empresas falla.
- El BNA publica el **real cada 100 unidades** (28.700 son 287 por real). Se
  muestra como lo publica el banco, con el aviso `×100` al lado, para que el
  número coincida con el de la web.

Si una fuente se cae, las otras siguen andando: la que falló muestra su último
valor bueno marcado en rojo como `sin conexión`, en lugar de un hueco.

### La cuarta fuente: el mensaje a mano

En la sección **3P** hay un botón para pegar el mensaje tal como llega, sin
ordenarlo:

```
Buen dia
1550/1555 usd.
1.20/1.2125 euros chicos.
1.17/1.185 euro de 500.
5.20/5.05 real.

Tomo cara chica y billetes manchados al 1%. (no deteriorados)
```

La regla es la posición del número: **el renglón que arranca con un número es
una cotización** (`1545/1550` = compra/venta, un solo número = venta); el que
arranca con palabras queda abajo como nota. Por eso "Tomo cara chica … al 1%"
no entra como si fuera un precio.

Ojo con los números acá: al revés que en las páginas, en estos mensajes el
punto y la coma son **siempre decimales** (`1.205` es el euro, no mil
doscientos cinco). Además se guarda el texto original, así `1,2025` se muestra
tal cual y no redondeado. El nombre de la fuente se puede cambiar (3P, Arghal,
el que uses).

## Mantenimiento

```bash
npm test        # parsers contra HTML real guardado en test/fixtures
npm run iconos  # regenera assets/ (íconos de la app y de la barra de menú)
```

Los sitios se leen con expresiones regulares acotadas, sin dependencias. Es la
parte frágil: si alguno cambia el HTML, `npm test` se pone en rojo y hay que
ajustar el parser en `src/sources.js`. Cuidado con los números, que cada fuente
los escribe distinto (`$1540`, `1.508,16`, `1476.0000`); eso lo resuelve
`parseNumber`, cubierto por tests.

Para revisar la interfaz sin abrir la app:

```bash
npx electron scripts/captura.js   # deja un PNG de cada estado en capturas/
```

## Empaquetar como .app

```bash
npm install --save-dev electron-builder
npm run build       # macOS -> dist/
npm run build:win   # Windows
```

## Estructura

```
src/main.js              proceso principal: 3 estados, arrastre, atajo, barra de menú
src/sources.js           lectura y parseo de las tres páginas
src/manual.js            parseo del mensaje que se carga a mano
src/medidas.js           tamaños de la ventana (compartidos con el banco de pruebas)
src/preload.js           puente al renderer (contextIsolation activo)
src/renderer/            interfaz: pestaña, botón y panel
scripts/captura.js       banco de pruebas visual
test/parsers.test.js     tests con HTML y mensajes reales
```
