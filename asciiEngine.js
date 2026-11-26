// Core pixel -> character sampling.
//
// Pipeline per cell:
//   1. Average raw RGB over the cell's source-pixel block (this is where
//      "pixelate" coarsens the sampling grid before we even get here --
//      see computeSampleGrid).
//   2. Convert to luminance (0-1).
//   3. Apply brightness/contrast.
//   4. Apply density bias: mappedLuminance = luminance ^ (1 / bias)
//        bias = 1 -> linear (no change)
//        bias < 1 -> curve pulled toward 0 -> favors darker/earlier ramp chars
//        bias > 1 -> curve pulled toward 1 -> favors lighter/later ramp chars
//   5. Map mappedLuminance to an index into the ramp string (dark -> light).
//   6. If color mode is on, keep the averaged RGB as the CSS color for that
//      character; otherwise discard hue entirely.
// Mostly transparent cells skip all of this and become a blank space.

// Past this many rows the grid gets fewer columns instead: very tall images
// (long screenshots) would otherwise mean millions of cells and freeze the tab.
const MAX_ROWS = 1000;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function luminance(r, g, b) {
  // Standard perceptual luminance weights
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function applyBrightnessContrast(lum, brightness, contrast) {
  // brightness: -100..100 -> additive shift
  // contrast: -100..100 -> multiplicative pivot around 0.5
  let v = lum + brightness / 100;
  const c = contrast / 100; // -1..1
  v = (v - 0.5) * (1 + c) + 0.5;
  return clamp01(v);
}

/**
 * Output grid size for an image. Monospace glyphs are roughly 0.55 as wide
 * as they are tall; heightScale lets the user compensate for that (or
 * exaggerate it) by changing how many rows the image gets.
 */
function computeGridSize(img, cols, heightScale) {
  const rows = Math.max(1, Math.round((img.height / img.width) * cols * (0.55 / heightScale)));
  if (rows <= MAX_ROWS) return { cols, rows };
  return { cols: Math.max(1, Math.round((cols * MAX_ROWS) / rows)), rows: MAX_ROWS };
}

/**
 * Reads the source image into a working canvas at a resolution matching
 * (cols x rows), where each output cell is the average color of its
 * corresponding block of source pixels. `pixelateBlocks` coarsens this
 * further by snapping the sampling grid to bigger blocks before averaging.
 */
function computeSampleGrid(img, cols, rows, pixelateBlocks, workCanvas) {
  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });

  // Effective sampling resolution
  const effCols = pixelateBlocks > 0 ? Math.max(1, Math.round(cols / (pixelateBlocks + 1))) : cols;
  const effRows = pixelateBlocks > 0 ? Math.max(1, Math.round(rows / (pixelateBlocks + 1))) : rows;

  workCanvas.width = effCols;
  workCanvas.height = effRows;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high"; // the default "low" skips most source pixels on big downscales
  ctx.drawImage(img, 0, 0, effCols, effRows);

  const { data } = ctx.getImageData(0, 0, effCols, effRows);

  // Build the final cols x rows grid, sampling (with repeat/nearest) from
  // the coarser effCols x effRows buffer when pixelate is active.
  const grid = new Array(rows);
  for (let y = 0; y < rows; y++) {
    grid[y] = new Array(cols);
    const sy = Math.min(effRows - 1, Math.floor((y / rows) * effRows));
    for (let x = 0; x < cols; x++) {
      const sx = Math.min(effCols - 1, Math.floor((x / cols) * effCols));
      const idx = (sy * effCols + sx) * 4;
      grid[y][x] = { r: data[idx], g: data[idx + 1], b: data[idx + 2], a: data[idx + 3] };
    }
  }
  return grid;
}

/**
 * Produces the final character grid.
 * Returns: { grid: { char, color }[][], cols, rowCount }
 */
function generateAsciiGrid(img, opts, workCanvas) {
  const { heightScale, pixelate, ramp, densityBias, brightness, contrast, colorMode } = opts;
  const { cols, rows } = computeGridSize(img, opts.cols, heightScale);

  const grid = computeSampleGrid(img, cols, rows, pixelate, workCanvas);
  // Split by what the user sees as one character, so emoji (even multi-part ones) stay whole.
  const rampChars = ramp.length > 0 ? Array.from(new Intl.Segmenter().segment(ramp), s => s.segment) : [" "];
  const rampLen = rampChars.length;

  const output = new Array(rows);
  for (let y = 0; y < rows; y++) {
    output[y] = new Array(cols);
    for (let x = 0; x < cols; x++) {
      const { r, g, b, a } = grid[y][x];
      if (a < 128) {
        output[y][x] = { char: " ", color: null };
        continue;
      }
      let lum = luminance(r, g, b);
      lum = applyBrightnessContrast(lum, brightness, contrast);

      // Density bias curve.
      const biased = clamp01(Math.pow(lum, 1 / densityBias));

      // Map: lum=0 (dark) -> ramp[0] ... lum=1 (light) -> ramp[last]
      // Ramp string is authored dark->light, so index scales directly with biased luminance.
      const idx = Math.min(rampLen - 1, Math.floor(biased * rampLen));
      const char = rampChars[idx];

      const color = colorMode ? `rgb(${r},${g},${b})` : null;
      output[y][x] = { char, color };
    }
  }

  return { grid: output, cols, rowCount: rows };
}
