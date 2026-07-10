// Renders an ascii grid ({grid, cols, rowCount}) into the <pre id="ascii-output">
// element, either as plain text (monochrome) or colored spans.

function renderAsciiToDOM(asciiResult, outputEl, colorMode) {
  const { grid } = asciiResult;

  if (!colorMode) {
    // Fast path: plain text, no spans needed.
    outputEl.textContent = grid.map(row => row.map(cell => cell.char).join("")).join("\n");
    return;
  }

  // Colored path: build with spans, batching consecutive same-color runs
  // per row to keep DOM size reasonable.
  const frag = document.createDocumentFragment();
  grid.forEach((row, rowIdx) => {
    let runColor = row[0]?.color;
    let runChars = "";

    const flushRun = () => {
      if (runChars.length === 0) return;
      const span = document.createElement("span");
      span.style.color = runColor;
      span.textContent = runChars;
      frag.appendChild(span);
    };

    row.forEach(cell => {
      if (cell.color === runColor) {
        runChars += cell.char;
      } else {
        flushRun();
        runColor = cell.color;
        runChars = cell.char;
      }
    });
    flushRun();

    if (rowIdx < grid.length - 1) frag.appendChild(document.createTextNode("\n"));
  });

  outputEl.textContent = "";
  outputEl.appendChild(frag);
}

/** Plain text version for export (.txt / clipboard) -- always monochrome, no color codes. */
function asciiGridToText(asciiResult) {
  return asciiResult.grid.map(row => row.map(cell => cell.char).join("")).join("\n");
}
