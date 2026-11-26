// Compose tab: layer data model, transform math (move/resize/rotate), and canvas compositing for export.

let __composeLayerIdCounter = 1;
function nextComposeLayerId() {
  return __composeLayerIdCounter++;
}

/**
 * Creates a new layer object from a baked ascii result.
 * @param {object} asciiResult 
 * @param {boolean} colorMode
 * @param {string} name
 */
function createComposeLayer(asciiResult, colorMode, name) {
  const naturalWidth = asciiResult.cols * CHAR_W;
  const naturalHeight = asciiResult.rowCount * CHAR_H;

  return {
    id: nextComposeLayerId(),
    name: name || "ASCII art",
    asciiResult,
    colorMode,
    x: 0,
    y: 0,
    width: naturalWidth,
    height: naturalHeight,
    naturalWidth,
    naturalHeight,
    rotation: 0, // degrees
    defaultTransform: null 
  };
}

function setLayerDefaultPlacement(layer, x, y) {
  layer.x = x;
  layer.y = y;
  layer.defaultTransform = { x, y, width: layer.width, height: layer.height, rotation: 0 };
}

function resetLayerTransform(layer) {
  if (!layer.defaultTransform) return;
  Object.assign(layer, layer.defaultTransform);
}

// ---------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------

function degToRad(d) { return (d * Math.PI) / 180; }
function radToDeg(r) { return (r * 180) / Math.PI; }

/** Rotates point (px,py) around (cx,cy) by `angleDeg` degrees. */
function rotatePoint(px, py, cx, cy, angleDeg) {
  const rad = degToRad(angleDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos
  };
}

/** Converts a screen-space point into the layer's local (unrotated) space. */
function screenToLocal(layer, screenX, screenY) {
  return rotatePoint(screenX, screenY, layer.x, layer.y, -layer.rotation);
}

function applyResize(layer, handle, screenX, screenY, minSize = 20) {
  const local = screenToLocal(layer, screenX, screenY);

  // Current bounding box in local space (centered at layer.x/layer.y).
  let left = layer.x - layer.width / 2;
  let right = layer.x + layer.width / 2;
  let top = layer.y - layer.height / 2;
  let bottom = layer.y + layer.height / 2;

  if (handle.includes("w")) left = Math.min(local.x, right - minSize);
  if (handle.includes("e")) right = Math.max(local.x, left + minSize);
  if (handle.includes("n")) top = Math.min(local.y, bottom - minSize);
  if (handle.includes("s")) bottom = Math.max(local.y, top + minSize);

  const newWidth = right - left;
  const newHeight = bottom - top;
  const newLocalCenterX = (left + right) / 2;
  const newLocalCenterY = (top + bottom) / 2;

  const newCenter = rotatePoint(newLocalCenterX, newLocalCenterY, layer.x, layer.y, layer.rotation);

  layer.x = newCenter.x;
  layer.y = newCenter.y;
  layer.width = newWidth;
  layer.height = newHeight;
}

/** Applies a rotation drag: angle from layer center to pointer, adjusted for the stalk's resting angle. */
function applyRotation(layer, screenX, screenY) {
  const dx = screenX - layer.x;
  const dy = screenY - layer.y;
  const angle = radToDeg(Math.atan2(dy, dx)) + 90;
  layer.rotation = angle;
}

// ---------------------------------------------------------------------
// Compositing for export
// ---------------------------------------------------------------------

/**
 * Renders every layer (bottom to top, i.e. array order) onto a canvas at
 * the given scale, respecting each layer's transform, honoring background
 * mode/color, and applying the global blend mode between the layer stack
 * and the background.
 *
 * @param {Array} layers          
 * @param {number} canvasW/H   
 * @param {object} opts
 * @param {"transparent"|"solid"} opts.bgMode
 * @param {string} opts.bgColor
 * @param {"normal"|"multiply"|"screen"} opts.blendMode
 * @param {number} opts.scale
 * @param {string} opts.ink       color for mono text
 */
function compositeComposeCanvas(layers, canvasW, canvasH, opts) {
  const { bgMode = "transparent", bgColor = "#0d0d0d", blendMode = "normal", scale = 1, ink = "#e8e8e8" } = opts;

  const out = document.createElement("canvas");
  out.width = canvasW * scale;
  out.height = canvasH * scale;
  const ctx = out.getContext("2d");
  ctx.scale(scale, scale);

  if (bgMode === "solid") {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // The layer stack is drawn at full output resolution, so 2x/4x exports stay sharp instead of being a 1x image blown up.
  const stack = document.createElement("canvas");
  stack.width = out.width;
  stack.height = out.height;
  const stackCtx = stack.getContext("2d");
  stackCtx.scale(scale, scale);

  layers.forEach(layer => {
    stackCtx.save();
    stackCtx.translate(layer.x, layer.y);
    stackCtx.rotate(degToRad(layer.rotation));
    stackCtx.translate(-layer.width / 2, -layer.height / 2);
    stackCtx.scale(layer.width / layer.naturalWidth, layer.height / layer.naturalHeight);
    drawAsciiGrid(stackCtx, layer.asciiResult, layer.colorMode, ink);
    stackCtx.restore();
  });

  ctx.save();
  ctx.globalCompositeOperation = blendMode === "normal" ? "source-over" : blendMode;
  ctx.drawImage(stack, 0, 0, canvasW, canvasH);
  ctx.restore();
  return out;
}
