#!/usr/bin/env python3
"""Genera los iconos de 3P sin dependencias externas (PNG a mano con zlib).

  python3 scripts/gen-icons.py

Salida en assets/: icon.png (app), trayTemplate.png y trayTemplate@2x.png (menu bar de macOS).
"""
import struct
import zlib
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"

# Bitmap 5x7 de los dos caracteres del logo.
GLYPHS = {
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
}
GLYPH_W, GLYPH_H, GAP = 5, 7, 1
WORD_W = GLYPH_W * 2 + GAP  # "3P" = 11 columnas


def write_png(path, width, height, pixels):
    """pixels: lista de filas, cada una lista de tuplas (r, g, b, a)."""
    raw = b"".join(
        b"\x00" + b"".join(struct.pack("BBBB", *px) for px in row) for row in pixels
    )

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)
    print(f"  {path.name}  {width}x{height}  {len(png)} bytes")


def blank(width, height):
    return [[(0, 0, 0, 0)] * width for _ in range(height)]


def draw_word(canvas, width, height, scale, color):
    """Dibuja '3P' escalado y centrado sobre el canvas."""
    ox = (width - WORD_W * scale) // 2
    oy = (height - GLYPH_H * scale) // 2
    for gi, ch in enumerate("3P"):
        for ry, row in enumerate(GLYPHS[ch]):
            for rx, bit in enumerate(row):
                if bit != "1":
                    continue
                px = ox + (gi * (GLYPH_W + GAP) + rx) * scale
                py = oy + ry * scale
                for dy in range(scale):
                    for dx in range(scale):
                        x, y = px + dx, py + dy
                        if 0 <= x < width and 0 <= y < height:
                            canvas[y][x] = color


def rounded_rect(canvas, width, height, radius, color):
    """Fondo con esquinas redondeadas y antialias por supersampling de 4x4.

    Solo se supersamplea el borde: a 1024x1024 el resto son 16 millones de
    muestras que siempre dan lo mismo (adentro o afuera) y tardan un minuto.
    """
    ss = 4
    for y in range(height):
        for x in range(width):
            # Distancia del centro del pixel a la esquina redondeada mas cercana.
            cx = x + 0.5
            cy = y + 0.5
            dx = max(radius - cx, cx - (width - radius), 0)
            dy = max(radius - cy, cy - (height - radius), 0)
            dist2 = dx * dx + dy * dy

            if dist2 <= (radius - 1) ** 2:  # bien adentro
                canvas[y][x] = color
                continue
            if dist2 >= (radius + 1) ** 2:  # bien afuera
                continue

            hits = 0
            for sy in range(ss):
                for sx in range(ss):
                    fx = x + (sx + 0.5) / ss
                    fy = y + (sy + 0.5) / ss
                    sdx = max(radius - fx, fx - (width - radius), 0)
                    sdy = max(radius - fy, fy - (height - radius), 0)
                    if (sdx * sdx + sdy * sdy) <= radius * radius:
                        hits += 1
            if hits:
                a = round(color[3] * hits / (ss * ss))
                canvas[y][x] = (color[0], color[1], color[2], a)


FONDO = (11, 15, 20, 255)
VERDE = (74, 222, 128, 255)


def main():
    ASSETS.mkdir(exist_ok=True)
    print("Generando iconos de 3P:")

    # Icono de la app: fondo oscuro redondeado + "3P" en verde.
    # 1024 porque de aca salen el .icns de macOS y el .ico de Windows, y
    # electron-builder no inventa detalle: lo que falte se ve borroso.
    size = 1024
    icon = blank(size, size)
    rounded_rect(icon, size, size, 224, FONDO)
    draw_word(icon, size, size, 64, VERDE)
    write_png(ASSETS / "icon.png", size, size, icon)

    # Iconos de la menu bar: glifo negro sobre transparente. macOS los invierte
    # solo por el sufijo "Template" en el nombre del archivo.
    for suffix, dim, scale in (("", 22, 2), ("@2x", 44, 4)):
        tray = blank(dim, dim)
        draw_word(tray, dim, dim, scale, (0, 0, 0, 255))
        write_png(ASSETS / f"trayTemplate{suffix}.png", dim, dim, tray)

    # Bandeja de Windows: ahi no existe el modo "template", el icono se dibuja
    # tal cual. Un glifo negro desaparece en la barra oscura (que es el default)
    # y uno blanco desaparece en la clara, asi que va el logo entero: el fondo
    # oscuro lo hace visible en los dos temas.
    for suffix, dim, scale, radio in (("", 16, 1, 3), ("@2x", 32, 2, 6)):
        tray = blank(dim, dim)
        rounded_rect(tray, dim, dim, radio, FONDO)
        draw_word(tray, dim, dim, scale, VERDE)
        write_png(ASSETS / f"trayWin{suffix}.png", dim, dim, tray)


if __name__ == "__main__":
    main()
