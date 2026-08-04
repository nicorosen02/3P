# 3P — el dólar siempre a la vista

Widget flotante que se queda en primer plano sobre cualquier ventana y muestra
la cotización del dólar de **DolarHoy**, **Infobae** y el **Banco Nación**,
actualizada cada 3 minutos, más una cuarta fuente: el mensaje del día, que es
**uno solo para todo el grupo** — lo carga cualquiera y le aparece a todos.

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

La posición, el ancho del panel y qué secciones quedaron abiertas se guardan en
`~/Library/Application Support/3P/config.json` (en Windows, `%APPDATA%\3P`).
Ahí también queda una copia del último mensaje del día leído, para arrancar
mostrándolo sin esperar a la red y no quedarse en blanco si el servidor no
contesta; pero el mensaje **vive en el servidor**, no en el archivo. Si `⌘⇧D` ya está tomado por otra app, 3P prueba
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

### La cuarta fuente: el mensaje del día, compartido

En la sección **3P** hay un botón para pegar el mensaje tal como llega, sin
ordenarlo. **Ese mensaje es uno solo para todos**: no se guarda en tu PC sino en
un endpoint propio (repo [3p-api](https://github.com/nicorosen02/3p-api)), y
todas las copias instaladas lo releen en la misma vuelta de 3 minutos que las
cotizaciones. Cualquiera del grupo puede publicarlo y **gana el último que
guarda**, así que abajo del panel se lee quién lo publicó y hace cuánto.

El botón dice *Publicar* y no *Guardar* justamente por eso. Mientras el
servidor no confirme, el editor queda abierto con el texto: si se corta la red,
lo escrito no se pierde. Y si el endpoint no contesta, la sección muestra el
último mensaje conocido marcado en rojo, igual que las otras fuentes.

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
npm run iconos  # regenera assets/ (íconos de la app y de las dos bandejas)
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

## Instalar (para el que lo va a usar)

Bajar el instalador de la última versión desde
[Releases](https://github.com/nicorosen02/3P/releases/latest):

- **Windows** — `3P-Setup-X.Y.Z.exe`. Se instala en la carpeta del usuario, así
  que **no pide contraseña de administrador**, y arranca solo al terminar.
- **macOS** — `3P-X.Y.Z.dmg` (Apple Silicon o Intel según el archivo).

Las dos primeras veces el sistema va a desconfiar, porque la app **no está
firmada** con un certificado de pago. No es un error, es el comportamiento
esperado:

| Sistema | Qué avisa | Cómo seguir |
| --- | --- | --- |
| Windows | "Windows protegió su PC" (SmartScreen) | **Más información** → **Ejecutar de todas formas** |
| macOS | "No se puede abrir porque no se puede verificar al desarrollador" | Clic derecho en la app → **Abrir** → **Abrir** |

Firmar la app sacaría el aviso, pero cuesta plata todos los años: certificado
EV para Windows (unos USD 300/año) y Apple Developer (USD 99/año). Para
repartirla entre conocidos no vale la pena.

Una vez instalado, 3P **no aparece en la barra de tareas**: vive al lado del
reloj, en el ícono `3P`. Si no se ve, está escondido en la flechita `^` de
íconos ocultos — se puede arrastrar afuera para dejarlo fijo.

### Actualizaciones

En **Windows se actualiza solo**: cada 6 horas mira si hay una versión nueva en
Releases, se la baja en segundo plano y la aplica la próxima vez que se abre la
app. En el menú del ícono se ve en qué anda ("Estás al día", "Bajando 1.0.1…",
"Reiniciar e instalar"). No hay que reinstalar nada a mano.

En **macOS no hay auto-update**: `electron-updater` exige que la app esté
firmada por Apple para aceptar el reemplazo. Ahí hay que bajar el `.dmg` nuevo.

## Conectar el mensaje compartido

El instalador tiene que saber a qué endpoint hablarle. Eso **no está en el
código** —este repo es público— sino en dos secretos del repositorio, que
`scripts/config-remoto.js` convierte en `src/remoto.json` justo antes de
compilar (ver `.github/workflows/release.yml`).

Una sola vez, después de desplegar [3p-api](https://github.com/nicorosen02/3p-api):

```bash
gh secret set TRESP_API    # https://TU-PROYECTO.vercel.app
gh secret set TRESP_TOKEN  # la misma clave que pusiste en Vercel
```

Las dos tienen que coincidir con lo que quedó en Vercel: `TRESP_API` es la
dirección del proyecto (sin barra al final) y `TRESP_TOKEN`, la clave del
grupo. Recién en el **próximo release** los instaladores salen con eso adentro:
las copias ya instaladas se actualizan solas y ahí empiezan a compartir.

Sin los secretos la app compila igual y funciona como antes, con el mensaje
guardado localmente. Es lo que pasa al clonar el repo y hacer `npm start`; para
probar contra el servidor en desarrollo:

```bash
TRESP_API=https://TU-PROYECTO.vercel.app TRESP_TOKEN=la-clave npm start
```

## Publicar una versión nueva

El release lo compila GitHub Actions (`.github/workflows/release.yml`) cuando
llega un tag `vX.Y.Z`. Compila Windows en un runner de Windows y macOS en uno de
macOS, y sube todo al mismo Release.

```bash
npm version patch        # sube package.json y crea el tag
git push --follow-tags   # dispara el workflow
```

El Release nace **en borrador**, y eso es a propósito: mientras esté en borrador
nadie lo ve y las apps instaladas no se actualizan. Es la oportunidad de probar
el `.exe` antes de que les llegue solo a todos. Cuando está probado:

```bash
gh release edit vX.Y.Z --draft=false
```

Recién ahí empieza a propagarse el auto-update.

El tag y la versión de `package.json` **tienen que coincidir**: el nombre del
Release lo pone `package.json`, no el tag, y si difieren las apps instaladas
buscan una versión que no existe. El workflow corta con un error si no coinciden.

Para compilar en local, sin publicar:

```bash
npm run build       # macOS -> dist/
npm run build:win   # Windows -> dist/3P-Setup-X.Y.Z.exe
```

`build:win` corre en una Mac (electron-builder se baja Wine solo para armar el
instalador NSIS). Un detalle que muerde: **la arquitectura de Windows está
clavada en `x64` en `package.json`**. Sin eso, electron-builder compila para la
arquitectura de la máquina que buildea — en una Mac con chip M eso da un
instalador `arm64` que **no arranca en una PC normal**, y el error recién
aparece del otro lado. Con `x64` andan todas, incluso las Windows ARM, que
emulan x64.

Lo que sube al Release y para qué sirve:

| Archivo | Para qué |
| --- | --- |
| `3P-Setup-X.Y.Z.exe` | El instalador que baja la gente |
| `latest.yml` | El manifiesto que leen las apps instaladas para saber que hay versión nueva — **si falta, el auto-update no funciona** |
| `.blockmap` | Permite bajar solo lo que cambió en vez de los 78 MB enteros |

## Estructura

```
src/main.js              proceso principal: 3 estados, arrastre, atajo, barra de menú
src/sources.js           lectura y parseo de las tres páginas
src/manual.js            parseo del mensaje que se carga a mano
src/remoto.js            lectura y publicación del mensaje compartido
src/medidas.js           tamaños de la ventana (compartidos con el banco de pruebas)
src/updater.js           auto-update contra GitHub Releases (solo Windows)
src/preload.js           puente al renderer (contextIsolation activo)
src/renderer/            interfaz: pestaña, botón y panel
scripts/captura.js       banco de pruebas visual
scripts/gen-icons.py     genera los íconos sin dependencias externas
scripts/config-remoto.js mete el endpoint y la clave en el build (no en git)
test/parsers.test.js     tests con HTML y mensajes reales
.github/workflows/       compila y publica el Release al pushear un tag
```

El ícono de la bandeja va por duplicado a propósito: macOS usa
`trayTemplate.png` (glifo negro que el sistema invierte solo según el tema) y
Windows usa `trayWin.png`, que lleva el logo entero con su fondo oscuro. En
Windows no existe el modo template, así que el glifo negro de macOS
desaparecería sobre la barra de tareas, que por defecto es oscura.
