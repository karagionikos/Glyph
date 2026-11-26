// Export helpers: file downloads, PNG rendering of ascii grids (respecting color mode), and copy-to-clipboard (always plain text).

// One character cell at 1x. Compose layer sizes and both PNG exports use it;
// the font size equals the row height, matching the CSS line-height: 1.
const CHAR_W = 7;
const CHAR_H = 12;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  window.GlyphToast?.show(`Downloaded ${filename}`);
}

function downloadTextFile(text, filename) {
  downloadBlob(new Blob([text], { type: "text/plain" }), filename);
}

function downloadCanvasPNG(canvas, filename) {
  canvas.toBlob(blob => {
    if (blob) return downloadBlob(blob, filename);
    // Usually means the canvas is past the browser's size limit.
    console.error("PNG export failed: canvas.toBlob returned null");
    alert("PNG export failed. Try a lower resolution.");
  }, "image/png");
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();

  try {
    const copied = document.execCommand("copy");
    if (!copied) throw new Error("Legacy clipboard copy failed");
  } finally {
    textarea.remove();
  }
}

/** Draws an ascii grid at 1x cell size, honoring per-cell color when colorMode is true. Callers apply any ctx.scale() first. */
function drawAsciiGrid(ctx, asciiResult, colorMode, ink) {
  ctx.font = `${CHAR_H}px 'SF Mono', Menlo, Consolas, monospace`;
  ctx.textBaseline = "top";
  asciiResult.grid.forEach((row, y) => {
    row.forEach((cell, x) => {
      ctx.fillStyle = colorMode && cell.color ? cell.color : ink;
      ctx.fillText(cell.char, x * CHAR_W, y * CHAR_H);
    });
  });
}

/**
 * Renders the ascii grid to a PNG and downloads it.
 *
 * @param {object} asciiResult
 * @param {boolean} colorMode
 * @param {string} filename
 * @param {object} opts
 * @param {"transparent"|"solid"} opts.bgMode
 * @param {string} opts.bgColor
 * @param {number} opts.scale     resolution multiplier (1, 2 or 4)
 * @param {string} opts.ink       color for mono text
 */
function exportAsciiToPNG(asciiResult, colorMode, filename, opts = {}) {
  const { bgMode = "transparent", bgColor = "#0a0a0a", scale = 1, ink = "#e8e8e8" } = opts;
  const width = asciiResult.cols * CHAR_W;
  const height = asciiResult.rowCount * CHAR_H;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Transparent mode: leave the canvas untouched
  if (bgMode === "solid") {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
  }

  drawAsciiGrid(ctx, asciiResult, colorMode, ink);
  downloadCanvasPNG(canvas, filename);
}

// ---- JSON export ----
function asciiGridToJSON(asciiResult) {
  const { grid, cols, rowCount } = asciiResult;
  const data = { cols, rowCount, rows: asciiGridToText(asciiResult).split("\n") };
  // Mono results have no colors: leave them out rather than writing one null per cell.
  if (grid.some(row => row.some(cell => cell.color))) data.colors = grid.map(row => row.map(cell => cell.color));
  return JSON.stringify(data);
}

function exportAsciiToJSON(asciiResult, filename) {
  downloadBlob(new Blob([asciiGridToJSON(asciiResult)], { type: "application/json" }), filename);
}
