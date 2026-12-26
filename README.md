# ChromaLab

Laboratorio virtual interactivo y abierto para aprender teoría del color, armonías perceptuales (HSL / OKLCH) e iluminación arquitectónica y de estudio en 3D.

**[Ver Demo en Línea / Live Demo](https://nestorfernando3.github.io/chromalab/)**

![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=github&logoColor=white)

## Un laboratorio abierto para quien enseña o aprende color

ChromaLab es un laboratorio virtual abierto, gratuito y accesible para cualquier escuela, taller, docente o persona autodidacta en el mundo. Funciona al 100% en el navegador con tipografía del sistema lista sin conexión, política de seguridad estricta (CSP), cero cuentas obligatorias y cero claves requeridas, y opera sin conexión como PWA con aviso discreto de actualización.

## Características principales (Estudio 3D · `index.html`)

- **9 lecciones interactivas** de teoría del color, percepción visual, luminancia OKLCH + daltonismo (`perceptual`), semiótica e iluminación con geometría de rig diferenciada.
- **Instrumento interactivo HSL / OKLCH accesible por teclado** con rueda cromática arrastrable, candado de armonía, aviso visible de recorte de gama sRGB en OKLCH, vista superior del rig `key / fill / rim` y telemetría Key/Fill en vivo.
- **Simulador de daltonismo (CVD) y valor monocromático en luz lineal** en tiempo real (`Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, `Mono` con atajo `M`).
- **Comparación instantánea A/B, reinicio de lección y atajos:** guarda y alterna dos estados con la cámara bloqueada (`A` / `B`), restablece las luces de la lección activa (`Shift+R`) y consulta los atajos con `?`.
- **7 modelos 3D optimizados con Meshopt + WebP**, incluyendo el sólido perceptual OKLCH y un bodegón de estudio para iluminación, con **0% GPU en reposo** mediante renderizado bajo demanda.
- **Exportador de ficha de práctica (PNG):** incluye título/autor opcional, render 3D y diagrama cromático (con simulación CVD/Mono opcional e insignia de Visión), fondo en HEX/OKLCH, razón Principal/Relleno (`Key/Fill`), tabla por fuente con HEX/HSL/OKLCH, ángulo polar, coordenadas 3D `(x, y, z)`, insignia `APAGADA`/`OFF`, límite legible de 5 luces (`+N` desbordamiento) y justificación semiótica.
- **Tutor formativo dual:** autocrítica local 100% sin conexión y diálogo socrático opcional con clave propia de Gemini (BYOK, almacenamiento por sesión por defecto y bloqueo automático en `<iframe>`/`?embed=true`).
- **Bilingüe** (español / inglés) y **100% estático / offline (PWA)**.

## Apartamento 4A (Laboratorio Arquitectónico 3D · `apartment.html`)

Recorrido en primera persona donde las lecciones cromáticas conviven con la iluminación doméstica real:

- **Tres zonas prácticas e interruptores físicos 3D:** sala de estar, rincón de estudio y cocina e isla con placas interactivas en pared (tecla `E`, clic o toque).
- **Cuatro ambientes Kelvin y deslizadores continuos (`1800K`–`10000K`):** Hogar cálido `2700K`, Galería neutra `4000K`, Luz de día `6500K` y Contraste cálido y frío (Sala `2700K`, Estudio `4000K`, Cocina `6500K`), más deslizador continuo de temperatura de cuerpo negro por zona.
- **Simulación de daltonismo (CVD) y modo `Mono` en luz lineal** aplicada directamente sobre el lienzo 3D del apartamento (`M`, con el HUD intacto) y **comparación instantánea A/B**.
- **5 puntos de vista rápidos (`1`–`5`):** Entrada, Sala de estar, Rincón de estudio, Cocina e isla y **Trío de calibración**.
- **Trío de calibración cromática:** esfera difusa mate, cilindro de metal cepillado y tarjeta gris neutra sobre la mesa de centro para leer difusión, reflejos especulares y balance de blancos.
- **Render inteligente bajo demanda:** **0% GPU en reposo** en ambas superficies, cámara libre por arrastre derecho sin bloqueo de puntero y controles táctiles en pantallas móviles.
- **Presets JSON bidireccionales y puente a Unity (opcional):** exporta e importa archivos `.json` (`schemaVersion: "1.0.0"`) directamente en el navegador para compartir ejercicios docentes sin instalar nada, y opcionalmente llévalos al proyecto URP incluido en `unity/Apartment4A/` (requiere tu propia instalación y licencia de Unity; ver [unity/Apartment4A/README.md](unity/Apartment4A/README.md)).

## Guías pedagógicas / Pedagogical Guides

- [Secuencia didáctica, fichas imprimibles de aula y rúbrica (Español)](docs/guia-pedagogica.md)
- [Open Didactic Sequence, Printable Exercise Cards & Rubric (English)](docs/pedagogical-guide.md)

## In English

ChromaLab is a free, open virtual color and 3D lighting laboratory built for educators, workshops, studios, and independent learners worldwide. It runs 100% client-side in modern desktop and mobile browsers with offline-first system typography, strict Content Security Policy (CSP), prompted PWA updates, zero mandatory accounts, and zero required API keys.

- **3D Studio (`index.html`):** 9 bilingual lessons (including OKLCH perceptual lightness, live sRGB gamut clipping, and CVD verification), keyboard-accessible HSL/OKLCH color wheel with visible sRGB gamut-clipping badges, top-down Key/Fill/Rim rig radar with live telemetry strip, real-time linear-light Mono (`M`) and CVD simulation (`Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, `Mono`), instant A/B snapshot comparison (`A`/`B`), lesson lighting reset (`Shift+R`), `?` keyboard shortcuts dialog, `0%` idle GPU on-demand rendering, 7 Meshopt-compressed 3D subjects with WebP thumbnails, PNG practice sheet exporter (author/title, backdrop HEX/OKLCH, Key/Fill ratio, polar angle, 3D `(x, y, z)`, `OFF` badges, optional CVD-baked render + diagram with Vision pill, 5-light table cap with `+N` overflow), and an offline-first formative tutor with optional BYOK Gemini feedback (session-only storage by default, automatically locked in `<iframe>`/`?embed=true`).
- **Apartment 4A (`apartment.html`):** First-person architectural walkthrough featuring three practical zones (`Living Room`, `Study Corner`, `Kitchen & Island`), interactive 3D wall switches (`E` key or click/tap), four Kelvin lighting moods (`2700K`, `4000K`, `6500K`, and `Warm-Cool Split` with Living `2700K`, Study `4000K`, Kitchen `6500K`), continuous `1800K`–`10000K` per-zone Kelvin sliders, linear-light Vision/CVD & `Mono` (`M`) simulation on the 3D canvas, instant A/B snapshot comparison, five quick viewpoints (`1`–`5`, including the dedicated Calibration Trio view), unlocked right-button drag look, a coffee-table Chromatic Calibration Trio (matte sphere, brushed metal cylinder, neutral gray card), `0%` idle GPU on-demand rendering, and lazy-loaded bidirectional JSON preset export/import playable directly in the browser (ideal for teacher-shared `.json` assignments with zero Unity required) or inside the optional `unity/Apartment4A/` URP companion (requires your own Unity installation and license; see [unity/Apartment4A/README.md](unity/Apartment4A/README.md)).
- **Teacher & Learner Guide:** See [docs/pedagogical-guide.md](docs/pedagogical-guide.md) for the four-moment didactic sequence, 11 comparative observation prompts, Calibration Trio protocol, 5 printable Classroom Exercise Cards, 6-item Pre-Submission Self-Check checklist, BYOK classroom privacy guidance, and offline PWA prep.

## Parámetros de URL y atajos / URL Query Parameters & Shortcuts

### Parámetros de URL / URL Query Parameters

| Parameter      | Values                                                                                                          | Behavior / Efecto                                                                                                                                                                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?lang=es\|en` | `es`, `en`                                                                                                      | Sets initial language and stays synced between Studio and Apartment 4A / Fija y sincroniza el idioma.                                                                                                                                                                        |
| `?lesson=<id>` | `hsv`, `complementary`, `analogous`, `triadic`, `contrast`, `semiotics`, `temperature`, `perceptual`, `sandbox` | Jumps directly to a lesson / Abre directamente la lección indicada.                                                                                                                                                                                                          |
| `?embed=true`  | `true`, `1`, `yes`, `on`                                                                                        | LMS / `<iframe>` embed mode — **Studio:** skips onboarding, hides header/footer/tip, collapses Controls (Lessons stay open), disables PWA prompts, and locks BYOK (offline tutor stays active); **Apartment 4A:** suppresses PWA prompts and preserves `?embed=` navigation. |

### Atajos de teclado y táctil / Keyboard & Touch Controls

| Surface / Superficie | Input / Entrada                                                    | Action / Acción                                                                                                                                |
| -------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **3D Studio**        | `Left` / `Right` Arrow, `1`–`9`, `R`, `Shift+R`, `M`, `A`/`B`, `?` | Prev/next lesson, jump to lessons 1–9, reset camera (`R`), reset lesson lights (`Shift+R`), Mono (`M`), A/B (`A`/`B`), shortcuts dialog (`?`). |
| **3D Studio**        | `Esc`, `Tab` + Arrows (`Shift` ±15°, `Home`/`End`, `PgUp`/`PgDn`)  | Close modals/drawers; keyboard-adjust color wheel hue handles and top-down rig radar angle/radius.                                             |
| **Apartment 4A**     | `W A S D` or Arrow keys, `Shift`, `1`–`5`, `M`                     | First-person walk/sprint, jump to 5 viewpoints (`5` = Calibration Trio), toggle canvas `Mono` check (`M`).                                     |
| **Apartment 4A**     | Click canvas, right-drag, `E`, `Esc`, `Enter`/`Space`              | Pointer-lock or unlocked right-drag look, toggle wall switch (`<= 3.2 m` locked / `<= 4.0 m` click), release lock / toggle mobile sheet.       |
| **Apartment 4A**     | Mobile dual touch pads & canvas tap                                | Left pad move (edge sprint), right pad or single-finger look, tap nearby switch to toggle.                                                     |

## Instalación, despliegue y pruebas / Install, Build, Preview & Tests

```bash
# Clonar repositorio / Clone repository
git clone https://github.com/nestorfernando3/chromalab.git
cd chromalab

# Instalar dependencias / Install dependencies
npm install

# Desarrollo / Development server
npm run dev

# Build (default base: /chromalab/ for GitHub Pages)
npm run build

# Build para dominio raíz / Self-hosting at root path (/)
VITE_BASE=/ npm run build

# Vista previa local del build / Local production preview
npm run preview

# Pruebas / Unit & integration tests
npm test
```

Los archivos estáticos se generan en `dist/`. / Static production files are output to `dist/`.

### Nota de despliegue y CSP / Deployment & CSP Notes

- **Base path (`VITE_BASE`) & canonical origin (`VITE_SITE_URL`):** `vite.config.js` defaults to `/chromalab/` and `https://nestorfernando3.github.io` for GitHub Pages builds and preview. Set `VITE_BASE=/` and `VITE_SITE_URL=https://your-domain.example` (trailing slashes are normalized automatically) when self-hosting elsewhere so OpenGraph and canonical URLs stay absolute.
- **Strict Content Security Policy & Offline Fonts:** Both HTML entrypoints use offline-first system font stacks (`font-src 'self'`, zero third-party font CDNs), strict bundled stylesheets, and `<meta name="referrer" content="no-referrer">`.
  - `index.html` (3D Studio) allows `script-src 'self' 'wasm-unsafe-eval'` strictly for `MeshoptDecoder` WASM geometry decoding and `connect-src 'self' https://generativelanguage.googleapis.com` for optional BYOK Gemini requests.
  - `apartment.html` (Apartment 4A) keeps Studio-only loader/Meshopt chunks isolated and enforces `script-src 'self'` and `connect-src 'self'` (zero `'wasm-unsafe-eval'` and zero external network connections).

## Stack Tecnológico / Tech Stack

- **Three.js** — 3D rendering, WebGL, and MeshoptDecoder
- **Vite + vite-plugin-pwa** — Multi-page bundler, prompted SW updates, and offline MPA caching
- **@google/genai** — Lazy-loaded optional client-side BYOK Gemini tutor (zero network requests without a user-supplied key)
- **Vitest** — Unit and integration test suite
- **Vanilla JS/CSS** — Zero runtime UI frameworks

## Licencia / License

MIT © Néstor De León — Laboratorio abierto para cualquier estudiante, docente, escuela o creador en el mundo. / Open laboratory for any learner, educator, school, or creator worldwide.
