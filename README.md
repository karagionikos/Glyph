# Glyph

A browser-based ASCII art generator. Upload an image, tune how it's sampled and mapped to characters, and export it as text or a PNG — then arrange multiple pieces on a free-form canvas in the Compose tab.

No build step, no dependencies, no backend. Everything runs client-side.

![Glyph](favicon.ico)

## Live demo

_Add your deployed URL here once hosted (e.g. GitHub Pages, Cloudflare Pages, Netlify)._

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

## Getting started

Clone the repo and serve the folder with any static file server:

```bash
git clone https://github.com/your-username/glyph.git
cd glyph
python3 -m http.server 8000
```

Then open `http://localhost:8000`. There's no build step — opening `index.html` directly in a browser also works, since all asset paths are relative.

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

## Deployment

Being fully static, Glyph deploys to any static host with zero configuration:

- **GitHub Pages** — enable Pages in repo settings, pointed at the root
- **Cloudflare Pages** / **Netlify** / **Vercel** — connect the repo or drag-and-drop the folder

No environment variables, no server, no build command needed.

## Known issues

- Uploading an SVG with no intrinsic width/height (only a `viewBox`) can cause a division-by-zero in the sizing math. The initial upload fails gracefully with an error message, but the app can end up in a broken state afterward — reload to recover if this happens.
- Compose layer drags aren't yet protected against interrupted pointer events (e.g. the pointer leaving the window mid-drag), which can occasionally leave a layer's drag state stuck.

Contributions addressing either are welcome.

## License

_Add a license (e.g. MIT) if you intend to open-source this._

## Credits

Created by [your name here]. Built entirely with vanilla HTML, CSS, and JavaScript.
