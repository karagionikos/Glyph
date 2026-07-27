// Export helpers: plain text download, PNG snapshot of the rendered ascii (respecting color mode), and copy-to-clipboard (always plain text).

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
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

/**
 * Renders the ascii grid to a PNG by drawing each character onto a canvas
 * with a monospace font, honoring per-cell color when colorMode is true.
 *
 * @param {object} asciiResult
 * @param {boolean} colorMode    
 * @param {string} filename
 * @param {object} opts
 * @param {"transparent"|"solid"} opts.bgMode
 * @param {string} opts.bgColor
 * @param {number} opts.scale     
 *                                 
 *                                 
 *                                 
 */
function exportAsciiToPNG(asciiResult, colorMode, filename, opts = {}) {
  const { bgMode = "transparent", bgColor = "#0a0a0a", scale = 1 } = opts;
  const { grid, cols, rowCount } = asciiResult;

  const baseCharW = 7;
  const baseCharH = 12;
  const baseFontPx = 12;

  const charW = baseCharW * scale;
  const charH = baseCharH * scale;

  const canvas = document.createElement("canvas");
  canvas.width = cols * charW;
  canvas.height = rowCount * charH;
  const ctx = canvas.getContext("2d");

  // Transparent mode: leave the canvas untouched
  if (bgMode === "solid") {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.font = `${baseFontPx * scale}px 'SF Mono', Menlo, Consolas, monospace`;
  ctx.textBaseline = "top";

  grid.forEach((row, y) => {
    row.forEach((cell, x) => {
      ctx.fillStyle = colorMode && cell.color ? cell.color : "#e8e8e8";
      ctx.fillText(cell.char, x * charW, y * charH);
    });
  });

  canvas.toBlob(blob => {
    if (!blob) {
      console.error("PNG export failed: canvas.toBlob returned null");
      alert("PNG export failed.");
      return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, "image/png");
}

// ---- JSON export ----
function asciiGridToJSON(asciiResult) {
  const { grid, cols, rowCount } = asciiResult;
  const rows = grid.map(row => row.map(cell => cell.char).join(""));
  const colors = grid.map(row => row.map(cell => cell.color ?? null));
  return JSON.stringify({ cols, rowCount, rows, colors }, null, 2);
}

function exportAsciiToJSON(asciiResult, filename) {
  const json = asciiGridToJSON(asciiResult);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
