<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/icon-nobg.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/icon-claro-nobg.png">
    <img src="docs/readme-assets/icon-claro-nobg.png" alt="files icono" width="180">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-3c5f99"></a>
  <img alt="Node.js 18 o superior" src="https://img.shields.io/badge/Node.js-%E2%89%A518-3c5f99">
  <img alt="Versión 0.2.0" src="https://img.shields.io/badge/versión-0.2.0-3c5f99">
  <img alt="Sin dependencias de producción" src="https://img.shields.io/badge/deps%20de%20producción-0-3c5f99">
  <img alt="Hecho para Termux" src="https://img.shields.io/badge/hecho%20para-Termux-14171c">
</p>

<p align="center"><strong>Un explorador de archivos local para tu teléfono y tu máquina.</strong><br>Ve a cualquier ruta, edita, previsualiza y organiza — sin salir del navegador.</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/shot-preview-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/shot-preview.png">
  <img alt="Vista principal de files: barra lateral, lista de archivos y vista previa de imagen" src="docs/readme-assets/shot-preview.png" width="100%">
</picture>

## Qué es

**files** es un explorador de archivos que corre en tu propio equipo y se abre en el navegador. Nació para usarse cómodo en **Termux** (Android), pero funciona en cualquier máquina con Node.js. Sin dependencias de producción, sin cuenta, sin nube: tus archivos se quedan donde están.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/banner-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/banner-light.png">
  <img alt="files — explorador local de archivos para Termux y Node.js" src="docs/readme-assets/banner-light.png" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Qué puedes hacer

- **Ir a cualquier ruta.** Escribe una ruta absoluta, `~`, `~/...` o una relativa (`../`). Autocompleta y recuerda recientes.
- **Navegar de verdad.** Lista y cuadrícula, búsqueda al vuelo, fijados, recientes, atrás/adelante y breadcrumb.
- **Crear, mover y organizar.** Nueva carpeta/archivo, renombrar, copiar, mover, duplicar, eliminar y selección múltiple.
- **Editar texto.** Editor integrado con guardar real, búsqueda/reemplazo, ir a línea y pestañas.
- **Vista previa con cabeza.** Imágenes (con carrusel de la carpeta), audio, video, PDF, Markdown y código con resaltado; CSV/TSV como tabla, JSON con formato y logs con filtro.
- **SVG y HTML de verdad.** Previsualización contenida en iframe (animación y scripts con interruptor), escala dentro del marco y resolución de recursos relativos.
- **Comparar y revisar.** Diff entre dos archivos y propiedades con hash SHA-256.
- **Comprimir y descomprimir.** ZIP/TAR/TGZ: crear, explorar, extraer uno o todo.
- **Subir archivos** y **descargar** carpetas como `.tar.gz`.
- **Pensado para el bolsillo.** Interfaz *mobile-first*, tema claro/oscuro y ajustes guardados.

## Instalación

Necesitas **Node.js 18 o superior**.

```bash
npm install -g github:farllirs/files
```

También puedes ejecutarlo sin instalar:

```bash
npx github:farllirs/files
```


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Uso

```bash
files
```

Abre la dirección que muestra (por defecto `http://127.0.0.1:4173`) en tu navegador.

```bash
files --port 8080
files --root ~/storage/shared
files --host 127.0.0.1 --port 4173
files --no-open
```

| Opción | Qué hace |
|---|---|
| `--root <ruta>` | Carpeta raíz al abrir (por defecto, tu carpeta personal) |
| `--port <n>` | Puerto (por defecto `4173`; si está ocupado, prueba el siguiente) |
| `--host <host>` | Host de escucha (por defecto `127.0.0.1`) |
| `--no-open` | No intenta abrir el navegador |
| `--help` | Muestra la ayuda |
| `--version` | Muestra la versión |

> `--host 127.0.0.1` mantiene el explorador solo en tu equipo (recomendado). Si lo expones en otra red, recuerda que da acceso a tus archivos.


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Una vuelta por dentro

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/shot-editor-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/shot-editor.png">
  <img alt="Editor integrado de files con numeración de líneas y guardado" src="docs/readme-assets/shot-editor.png" width="100%">
</picture>

El editor guarda de verdad en el archivo. La vista previa de SVG/HTML corre en un marco contenido (con animación y scripts que puedes activar o apagar), y las imágenes de una carpeta se pueden recorrer en carrusel sin salir de la vista.

## Temas con personalidad

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/shot-themes-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/shot-themes.png">
  <img alt="Ajustes de files con los tres temas: Soi, Nagí y Rena" src="docs/readme-assets/shot-themes.png" width="100%">
</picture>

Tres temas, cada uno con su propio carácter (colores, forma de la interfaz e íconos):

| Tema | Carácter | Paleta |
|---|---|---|
| <img src="public/characters/soi-sub.svg" width="18" height="18" alt=""> **Soi** | suave y redondeado | azul |
| <img src="public/characters/nagi-sub.svg" width="18" height="18" alt=""> **Nagí** | vivo y angular | ámbar miel |
| <img src="public/characters/rena-sub.svg" width="18" height="18" alt=""> **Rena** | fino y sereno | carmín |

Cada tema trae modo claro, oscuro o automático.


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Seguridad, sin adornos

- El acceso a archivos se resuelve y se limita a la raíz que elijas (`--root`).
- Las rutas sensibles (`.ssh`, `.gnupg`, etc.) se bloquean y no se listan.
- La escritura de archivos y la ejecución de comandos del sistema van por confirmación en la interfaz.
- La vista previa de HTML corre aislada (`sandbox`); los scripts están apagados por defecto.
- Por defecto escucha en `127.0.0.1`: solo tu equipo.

## Desarrollo

```bash
git clone https://github.com/farllirs/files.git
cd files
node bin/files.js --root .
```

No hay dependencias de producción ni paso de compilación: el servidor es Node.js y la interfaz es HTML/CSS/JS servido tal cual.


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Hecho con

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/lenguajes-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/lenguajes-claro.svg">
  <img alt="Lenguajes del proyecto: JavaScript, CSS y HTML" src="docs/readme-assets/lenguajes-claro.svg" width="100%">
</picture>

<details>
  <summary>Más cifras del proyecto</summary>
  <br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/stats-oscuro.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/stats-claro.svg">
    <img alt="Cifras del proyecto contadas del código fuente" src="docs/readme-assets/stats-claro.svg" width="100%">
  </picture>
  <sub>Cifras contadas del código fuente con <a href="https://github.com/farllirs/sorena-readme-skill">SORENA README Skill</a>. No incluyen dependencias.</sub>
</details>


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/separador-oscuro.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/separador-claro.svg">
  <img alt="" src="docs/readme-assets/separador-claro.svg" width="100%">
</picture>

## Créditos

- Código: [farllirs](https://github.com/farllirs), bajo licencia [MIT](LICENSE).
- Personajes e íconos (Soi, Nagí, Rena): obra original de farllirs — uso **no comercial**, ver [CREDITS.md](CREDITS.md) y la [ficha de personajes](https://github.com/farllirs/farllirs/tree/main/personajes).
- Los sub-íconos decorativos (gato, estrella, calavera) también son obra original de farllirs.
