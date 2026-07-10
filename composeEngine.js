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
  const charW = 7;
  const charH = 12;
  const naturalWidth = asciiResult.cols * charW;
  const naturalHeight = asciiResult.rowCount * charH;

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

/**
 * Returns the 4 corners of a layer in screen space, in order:
 * top-left, top-right, bottom-right, bottom-left.
 */
function getLayerCorners(layer) {
  const hw = layer.width / 2;
  const hh = layer.height / 2;
  const local = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh }
  ];
  return local.map(p => rotatePoint(layer.x + p.x, layer.y + p.y, layer.x, layer.y, layer.rotation));
}

/** Position of the rotation handle (above top-center, offset by a fixed stalk length). */
function getRotationHandlePos(layer, stalkLength = 28) {
  const local = { x: layer.x, y: layer.y - layer.height / 2 - stalkLength };
  return rotatePoint(local.x, local.y, layer.x, layer.y, layer.rotation);
}

/** Hit-test: is screen point (x,y) inside this layer's rotated bounding box? */
function isPointInLayer(layer, x, y) {
  const local = screenToLocal(layer, x, y);
  const hw = layer.width / 2;
  const hh = layer.height / 2;
  return (
    local.x >= layer.x - hw &&
    local.x <= layer.x + hw &&
    local.y >= layer.y - hh &&
    local.y <= layer.y + hh
  );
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
 */
function compositeComposeCanvas(layers, canvasW, canvasH, opts) {
  const { bgMode = "transparent", bgColor = "#0d0d0d", blendMode = "normal", scale = 1 } = opts;

  const out = document.createElement("canvas");
  out.width = canvasW * scale;
  out.height = canvasH * scale;
  const ctx = out.getContext("2d");
  ctx.scale(scale, scale);

  if (bgMode === "solid") {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  const stack = document.createElement("canvas");
  stack.width = canvasW;
  stack.height = canvasH;
  const stackCtx = stack.getContext("2d");

  const charBaseW = 7;
  const charBaseH = 12;
  const baseFontPx = 12;

  layers.forEach(layer => {
    const { grid, cols, rowCount } = layer.asciiResult;
    const scaleX = layer.width / layer.naturalWidth;
    const scaleY = layer.height / layer.naturalHeight;

    stackCtx.save();
    stackCtx.translate(layer.x, layer.y);
    stackCtx.rotate(degToRad(layer.rotation));
    stackCtx.translate(-layer.width / 2, -layer.height / 2);
    stackCtx.scale(scaleX, scaleY);

    stackCtx.font = `${baseFontPx}px 'SF Mono', Menlo, Consolas, monospace`;
    stackCtx.textBaseline = "top";

    grid.forEach((row, y) => {
      row.forEach((cell, x) => {
        stackCtx.fillStyle = layer.colorMode && cell.color ? cell.color : "#e8e8e8";
        stackCtx.fillText(cell.char, x * charBaseW, y * charBaseH);
      });
    });

    stackCtx.restore();
  });

  ctx.save();
  ctx.globalCompositeOperation = blendMode === "normal" ? "source-over" : blendMode;
  ctx.drawImage(stack, 0, 0);
  ctx.restore();
  return out;
}
