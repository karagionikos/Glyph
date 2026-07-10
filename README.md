# Glyph

A browser-based ASCII art generator. Upload an image, tune how it's sampled and mapped to characters, and export it as text or a PNG — then arrange multiple pieces on a free-form canvas in the Compose tab.

No build step, no dependencies, no backend. Everything runs client-side.

![Glyph](favicon.ico)

## Live demo

(https://karagionikos.github.io/Glyph/)

## Features

**Generate**
- Drag-and-drop or browse to upload PNG, JPG, WEBP, SVG, or GIF
- Character ramp presets (Standard, Blocks, Detailed, Minimal), a free-text ramp editor, a "generate random" ramp button, and a density bias curve to skew output toward darker or lighter characters
- Sampling controls: output width, height scale (compensates for monospace character aspect ratio), and pixelation
- Tone controls: brightness, contrast, and Mono/Original color modes
- Transparent or solid background, with a color picker
- Export as copied text, `.txt`, or `.png` at 1x/2x/4x resolution
- Zoom via buttons or scroll wheel
- Section-level and global reset controls
- Send the current result to Compose as a new layer

**Compose**
- Layer multiple images/ASCII pieces on one canvas
- Full pointer-driven transforms per layer: move, resize, and rotate, with rotation-aware resize handles
- Layer list with thumbnails, per-layer reset, and delete
- Background (transparent/solid) and blend modes (Normal/Multiply/Screen)
- Export the full composition as PNG at 1x/2x/4x

**Shared**
- Dark/light theme, persisted locally
- Optional UI sound effects, persisted locally

## Project structure

```
.
├── index.html          Markup for both tabs, all controls
├── style.css            Styling, theming via CSS custom properties
├── app.js                Generate tab: state, rendering, UI wiring
├── composeApp.js       Compose tab: layers, canvas, pointer interaction, export
├── asciiEngine.js       Core pixel → character sampling (pure logic, no DOM)
├── composeEngine.js    Layer data model + transform geometry (pure logic, no DOM)
├── renderer.js            Renders a character grid to the DOM or plain text
├── exportModule.js     Download / copy / PNG export helpers
├── imageLoader.js        File → HTMLImageElement, with lenient MIME/extension checking
├── presets.js              Ramp preset strings + random ramp generator
├── fonts/                    UI display font
└── sounds/                 UI click sound effects
```

**Script load order** (see `index.html`): `presets → imageLoader → asciiEngine → renderer → exportModule → composeEngine → app → composeApp`. Plain scripts, no bundler — order matters.

### Architecture

Engine files (`asciiEngine.js`, `composeEngine.js`) are pure functions with no DOM access. App files (`app.js`, `composeApp.js`) own all state, event wiring, and rendering. This keeps the core sampling and transform math easy to reason about independent of the UI.

Compose layers are **baked**: once an image or ASCII result becomes a layer, its character grid is fixed — only position, size, and rotation stay editable afterward.

## Browser support

Built on Canvas 2D, Pointer Events, and the async Clipboard API (with a fallback for older browsers). Any current evergreen browser (Chrome, Firefox, Safari, Edge) works. No transpilation, so this targets browsers with native ES2017+ support.

## Credits

Drew inspiration from https://asciinator.app/ & Nothing's phones, os, aesthetic, and their dot57 font.
Built entirely with vanilla HTML, CSS, and JavaScript.
