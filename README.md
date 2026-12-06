# ChromaLab

Laboratorio virtual interactivo y abierto para aprender teoría del color, armonías perceptuales (HSL / OKLCH) e iluminación arquitectónica y de estudio en 3D.

**[Ver Demo en Línea](https://nestorfernando3.github.io/chromalab/)**

![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=github&logoColor=white)

## Un laboratorio abierto para quien enseña o aprende color

ChromaLab es un laboratorio virtual abierto, gratuito y accesible para cualquier escuela, taller, docente o persona autodidacta en el mundo. Funciona por completo en el navegador, sin cuentas, servidores ni claves obligatorias, y trabaja sin conexión como PWA.

## Características principales

- **8 lecciones interactivas** de teoría del color, percepción visual, semiótica e iluminación
- **Instrumento interactivo HSL / OKLCH** con rueda cromática arrastrable, bloqueo de ángulos de armonía y vista superior del rig `key / fill / rim`
- **Simulador de daltonismo (CVD) y valor monocromático** en tiempo real (`Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, `Mono`)
- **7 modelos 3D optimizados con Meshopt + WebP**, incluyendo el sólido perceptual OKLCH y un bodegón de estudio para iluminación
- **Exportador de ficha de práctica (PNG)** con render 3D, diagrama cromático, tabla HEX / HSL / OKLCH por luz y justificación semiótica
- **Tutor formativo dual** con autocrítica local sin conexión y diálogo socrático opcional con clave propia de Gemini (BYOK)
- **Bilingüe** (español / inglés) y **100% estático / offline (PWA)**

## Apartamento 4A (Laboratorio Arquitectónico 3D)

Recorrido en primera persona (`apartment.html` o desde la cabecera del estudio) donde las lecciones cromáticas conviven con la iluminación doméstica real:

- **Tres zonas prácticas e interruptores físicos 3D:** sala de estar, rincón de estudio y cocina e isla con placas de interruptor interactivas en pared (tecla `E` o clic/toque).
- **Cuatro ambientes Kelvin:** Hogar cálido `2700K`, Galería neutra `4000K`, Luz de día `6500K` y Contraste cálido y frío, además de selector de temperatura por zona.
- **Puntos de vista rápidos:** Entrada, Sala de estar, Rincón de estudio y Cocina e isla.
- **Trío de calibración cromática:** esfera difusa mate, cilindro de metal cepillado y tarjeta gris neutra sobre la mesa de centro para leer difusión, reflejos especulares y balance de blancos.
- **Render inteligente bajo demanda:** se detiene por completo cuando estás quieto (`0%` GPU en reposo) y ofrece controles táctiles en pantallas móviles.
- **Puente a Unity (opcional):** botón de exportación a JSON compatible con el proyecto URP incluido en `unity/Apartment4A/` (posiciones, colores, intensidades, Kelvin y pose de cámara). Requiere tu propia instalación y licencia de Unity; el laboratorio web funciona al 100% sin ella (ver `unity/Apartment4A/README.md`).

## Guías pedagógicas

- [Secuencia didáctica y guía pedagógica (Español)](docs/guia-pedagogica.md)
- [Open Didactic Sequence and Pedagogical Guide (English)](docs/pedagogical-guide.md)

## In English

ChromaLab is a free, open virtual color and 3D lighting laboratory built for educators, workshops, studios, and independent learners worldwide. It runs 100% client-side in modern desktop and mobile browsers (with offline PWA support, zero mandatory accounts, and zero required API keys).

- **3D Studio (`index.html`):** 8 bilingual lessons, HSL/OKLCH interactive color wheel, top-down Key/Fill/Rim rig diagram, real-time Mono and CVD simulation (`Protanopia`, `Deuteranopia`, `Tritanopia`), 7 Meshopt-compressed 3D subjects, PNG practice sheet exporter, and an offline-first formative tutor with optional BYOK Gemini feedback.
- **Apartment 4A (`apartment.html`):** First-person architectural walkthrough featuring three practical zones (`Living Room`, `Study Corner`, `Kitchen & Island`), interactive 3D wall switches (`E` key or click/tap), four Kelvin lighting moods (`2700K`, `4000K`, `6500K`, `Warm-Cool Split`), four quick viewpoints, a coffee-table Chromatic Calibration Trio (matte sphere, brushed metal cylinder, neutral gray card), on-demand `0%` idle GPU rendering, and an optional JSON preset bridge for the `unity/Apartment4A/` URP project (requires your own Unity installation and license; see `unity/Apartment4A/README.md`).

## Instalación

```bash
# Clonar repositorio
git clone https://github.com/nestorfernando3/chromalab.git
cd chromalab

# Instalar dependencias
npm install

# Ejecutar en modo desarrollo
npm run dev
```

## Build

```bash
npm run build
```

Los archivos estáticos se generan en la carpeta `dist/`.

## Tests

```bash
npm test
```

## Stack Tecnológico

- **Three.js** — Gráficos 3D, WebGL y MeshoptDecoder
- **Vite + vite-plugin-pwa** — Bundler, desarrollo y soporte offline
- **Vitest** — Pruebas unitarias y de integración
- **Vanilla JS/CSS** — Sin frameworks adicionales

## Licencia

MIT © Néstor De León — Laboratorio abierto para cualquier estudiante, docente, escuela o creador en el mundo.
