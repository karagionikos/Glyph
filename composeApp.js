(() => {
  const $ = id => document.getElementById(id);

  const composeState = {
    layers: [],           // bottom -> top (array order = z-order)
    selectedLayerId: null,
    bgMode: "transparent",
    bgColor: "#0d0d0d",
    blendMode: "normal",
    pngScale: 1
  };

  // ---- DOM refs ----
  const viewport = $("compose-viewport");
  const canvasEl = $("compose-canvas");
  const emptyEl = $("compose-empty");
  const fileInput = $("compose-file-input");
  const dropzone = $("compose-dropzone");
  const addCurrentBtn = $("btn-add-current-ascii");

  const elementsList = $("elements-list");
  const elementsEmptyNote = $("elements-empty-note");

  const bgModeBtns = document.querySelectorAll("#compose-bg-mode-group .segment-btn");
  const bgColorRow = $("compose-bg-color-row");
  const bgColorInput = $("compose-bg-color-input");
  const blendModeSelect = $("compose-blend-mode");

  const resolutionSelect = $("compose-resolution-select");
  const exportPngBtn = $("compose-export-png");
  const clearBtn = $("compose-clear");

  const zoomPctEl = $("compose-zoom-pct");
  const zoomInBtn = $("compose-zoom-in");
  const zoomOutBtn = $("compose-zoom-out");

  const workCanvas = $("work-canvas"); // reused offscreen canvas from Generate

  let composeZoom = 1;

  // Placement offset so successive layers don't stack exactly on top of each other -- each new layer nudges diagonally from the last.
  let placementNudge = 0;

  // ---------------------------------------------------------------------
  // Layer list (Elements panel)
  // ---------------------------------------------------------------------

  function refreshUI() {
    renderElementsList();
    renderCanvasLayers();
    updateEmptyState();
    updateExportEnabled();
  }

  function updateEmptyState() {
    const hasLayers = composeState.layers.length > 0;
    emptyEl.hidden = hasLayers;
    canvasEl.hidden = !hasLayers;
  }

  function updateExportEnabled() {
    exportPngBtn.disabled = composeState.layers.length === 0;
  }

  const formatDims = layer => `${Math.round(layer.width)} × ${Math.round(layer.height)}`;

  function renderElementsList() {
    // Rebuilding the rows drops keyboard focus, so note which layer and control
    // had it, and put it back afterwards.
    const focusedEl = elementsList.contains(document.activeElement) ? document.activeElement : null;
    const focusedRow = focusedEl?.closest(".element-row");
    const focusedIndex = focusedRow ? [...elementsList.children].indexOf(focusedRow) : -1;
    const focusedControl = focusedEl && [".element-select", ".layer-reset-btn", ".layer-delete-btn"].find(sel => focusedEl.matches(sel));

    elementsList.innerHTML = "";
    elementsEmptyNote.hidden = composeState.layers.length > 0;

    // Show topmost layer first in the list (common layer-panel convention), so index numbering reflects visual stacking from top down.
    const topDown = [...composeState.layers].reverse();

    topDown.forEach((layer, displayIdx) => {
      const isSelected = layer.id === composeState.selectedLayerId;
      const li = document.createElement("li");
      li.className = "element-row" + (isSelected ? " selected" : "");
      li.dataset.layerId = layer.id;

      const thumbText = asciiGridToText(layer.asciiResult);

      li.innerHTML = `
        <span class="element-index">${displayIdx + 1}</span>
        <span class="element-thumb" aria-hidden="true"><pre>${escapeHtml(thumbText)}</pre></span>
        <button type="button" class="element-info element-select" aria-pressed="${isSelected}" aria-describedby="elements-keys-hint">
          <span class="element-name">${escapeHtml(layer.name)}</span>
          <span class="element-dims">${formatDims(layer)}</span>
        </button>
        <span class="element-actions">
          <button class="icon-btn layer-reset-btn" title="Reset position/size/rotation">
            <svg viewBox="0 0 24 24" width="14" height="14"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="icon-btn layer-delete-btn" title="Delete layer">
            <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
        </span>
      `;

      li.addEventListener("click", e => {
        if (e.target.closest(".layer-reset-btn") || e.target.closest(".layer-delete-btn")) return;
        selectLayer(layer.id);
      });

      li.querySelector(".layer-reset-btn").addEventListener("click", e => {
        e.stopPropagation();
        resetLayerTransform(layer);
        refreshUI();
      });

      li.querySelector(".layer-delete-btn").addEventListener("click", e => {
        e.stopPropagation();
        deleteLayer(layer.id);
      });

      elementsList.appendChild(li);
    });

    if (focusedEl) {
      const rows = elementsList.children;
      const target =
        elementsList.querySelector(`.element-row[data-layer-id="${focusedRow?.dataset.layerId}"] ${focusedControl}`) ||
        rows[Math.min(focusedIndex, rows.length - 1)]?.querySelector(".element-select") || // its layer was deleted: the row now in its place
        fileInput; // no layers left: back to Upload
      target.focus();
    }
  }

  // ---- Keyboard editing ----
  // The focused row's name button takes the same move / resize / rotate the
  // canvas handles give a pointer. Resize uses Ctrl (Option on Mac), because
  // Alt+Left is Back in Windows browsers and Cmd+Left is Back on Mac.
  const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const MIN_LAYER_SIZE = 20; // same floor as applyResize()
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  if (IS_MAC) document.querySelector("[data-resize-key]").textContent = "Option";

  elementsList.addEventListener("keydown", e => {
    const btn = e.target.closest(".element-select");
    if (!btn) return;
    const layer = composeState.layers.find(l => String(l.id) === btn.closest(".element-row").dataset.layerId);
    if (!layer) return;

    const step = e.shiftKey ? 10 : 1;
    const resizeKey = IS_MAC ? e.altKey : e.ctrlKey;
    const rotate = e.key === "[" || e.code === "BracketLeft" ? -1 : e.key === "]" || e.code === "BracketRight" ? 1 : 0;

    if (ARROWS[e.key]) {
      const [dx, dy] = ARROWS[e.key];
      if (resizeKey) {
        // Grows or shrinks around the centre, so a rotated layer stays put.
        layer.width = Math.max(MIN_LAYER_SIZE, layer.width + dx * step);
        layer.height = Math.max(MIN_LAYER_SIZE, layer.height + dy * step);
      } else {
        layer.x += dx * step;
        layer.y += dy * step;
      }
    } else if (rotate) {
      layer.rotation += rotate * (e.shiftKey ? 15 : 1);
    } else {
      return;
    }

    e.preventDefault();
    if (layer.id !== composeState.selectedLayerId) return selectLayer(layer.id); // full redraw with handles; focus is restored
    updateLayerElementTransform(layer);
    btn.querySelector(".element-dims").textContent = formatDims(layer);
  });

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function selectLayer(id) {
    composeState.selectedLayerId = id;
    refreshUI();
  }

  function deleteLayer(id) {
    composeState.layers = composeState.layers.filter(l => l.id !== id);
    if (composeState.selectedLayerId === id) composeState.selectedLayerId = null;
    refreshUI();
  }

  // ---------------------------------------------------------------------
  // Canvas rendering (DOM-based layers, positioned via CSS transform)
  // ---------------------------------------------------------------------

  function renderCanvasLayers() {
    canvasEl.innerHTML = "";

    composeState.layers.forEach(layer => {
      const el = document.createElement("div");
      el.className = "compose-layer" + (layer.id === composeState.selectedLayerId ? " selected" : "");
      el.dataset.layerId = layer.id;

      // Layers are baked, so their text (thousands of colored spans for a
      // photo) is built once and moved into each redraw instead of rebuilt.
      if (!layer.preEl) {
        layer.preEl = document.createElement("pre");
        layer.preEl.style.width = `${layer.naturalWidth}px`;
        layer.preEl.style.height = `${layer.naturalHeight}px`;
        renderAsciiToDOM(layer.asciiResult, layer.preEl, layer.colorMode);
      }
      el.appendChild(layer.preEl);
      applyLayerTransform(el, layer);

      if (layer.id === composeState.selectedLayerId) {
        appendHandles(el);
      }

      el.addEventListener("pointerdown", e => startMove(e, layer));
      canvasEl.appendChild(el);
    });
  }

  function appendHandles(el) {
    const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
    handles.forEach(pos => {
      const h = document.createElement("div");
      h.className = `resize-handle ${pos}`;
      h.dataset.handle = pos;
      h.addEventListener("pointerdown", e => {
        e.stopPropagation();
        startResize(e, pos);
      });
      el.appendChild(h);
    });

    const stalk = document.createElement("div");
    stalk.className = "rotate-handle-stalk";
    el.appendChild(stalk);

    const rotateHandle = document.createElement("div");
    rotateHandle.className = "rotate-handle";
    rotateHandle.addEventListener("pointerdown", e => {
      e.stopPropagation();
      startRotate(e);
    });
    el.appendChild(rotateHandle);
  }

  // ---------------------------------------------------------------------
  // Pointer interaction: move / resize / rotate
  // ---------------------------------------------------------------------
  // All layer transform math happens in "canvas space"

  function toCanvasSpace(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / composeZoom,
      y: (clientY - rect.top) / composeZoom
    };
  }

  let activeDrag = null; // { type: 'move'|'resize'|'rotate', layer, handle, startX, startY, startLayer }

  function startMove(e, layer) {
    if (e.target.closest(".resize-handle") || e.target.closest(".rotate-handle")) return;
    selectLayer(layer.id);
    const p = toCanvasSpace(e.clientX, e.clientY);
    activeDrag = {
      type: "move",
      layer,
      startPointerX: p.x,
      startPointerY: p.y,
      startLayerX: layer.x,
      startLayerY: layer.y
    };
    beginDragListeners();
  }

  function startResize(e, handle) {
    const layer = getSelectedLayer();
    if (!layer) return;
    activeDrag = { type: "resize", layer, handle };
    beginDragListeners();
  }

  function startRotate(e) {
    const layer = getSelectedLayer();
    if (!layer) return;
    activeDrag = { type: "rotate", layer };
    beginDragListeners();
  }

  // A touch can end in pointercancel instead of pointerup (system gestures, the browser taking over).
  function beginDragListeners() {
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragEnd);
  }

  function onDragMove(e) {
    if (!activeDrag) return;
    const p = toCanvasSpace(e.clientX, e.clientY);

    if (activeDrag.type === "move") {
      const dx = p.x - activeDrag.startPointerX;
      const dy = p.y - activeDrag.startPointerY;
      activeDrag.layer.x = activeDrag.startLayerX + dx;
      activeDrag.layer.y = activeDrag.startLayerY + dy;
    } else if (activeDrag.type === "resize") {
      applyResize(activeDrag.layer, activeDrag.handle, p.x, p.y);
    } else if (activeDrag.type === "rotate") {
      applyRotation(activeDrag.layer, p.x, p.y);
    }

    // Cheap path during the drag itself: write position/size/rotation directly onto the already-existing DOM node instead of tearing down and rebuilding every layer
    updateLayerElementTransform(activeDrag.layer);
  }

  function updateLayerElementTransform(layer) {
    const el = canvasEl.querySelector(`.compose-layer[data-layer-id="${layer.id}"]`);
    if (el) applyLayerTransform(el, layer);
  }

  function applyLayerTransform(el, layer) {
    el.style.left = `${layer.x - layer.width / 2}px`;
    el.style.top = `${layer.y - layer.height / 2}px`;
    el.style.width = `${layer.width}px`;
    el.style.height = `${layer.height}px`;
    el.style.transform = `rotate(${layer.rotation}deg)`;
    // Stretch the baked natural-size text to the layer's current size, like ctx.scale() at export.
    layer.preEl.style.transform = `scale(${layer.width / layer.naturalWidth}, ${layer.height / layer.naturalHeight})`;
  }

  function onDragEnd() {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragEnd);
    activeDrag = null;
    refreshUI(); // one full, correct rebuild now that the drag has settled
  }

  function getSelectedLayer() {
    return composeState.layers.find(l => l.id === composeState.selectedLayerId) || null;
  }

  // Clicking empty canvas space deselects.
  canvasEl.addEventListener("pointerdown", e => {
    if (e.target === canvasEl) {
      composeState.selectedLayerId = null;
      refreshUI();
    }
  });

  // ---------------------------------------------------------------------
  // Adding layers
  // ---------------------------------------------------------------------

  function addLayerFromResult(asciiResult, colorMode, name) {
    const layer = createComposeLayer(asciiResult, colorMode, name);

    // canvasEl is `hidden` whenever there are zero layers
    canvasEl.hidden = false;
    emptyEl.hidden = true;

    // Default placement: centered in the canvas viewport, with a small diagonal nudge per successive layer so they don't perfectly overlap.
    const cx = (canvasEl.offsetWidth || 600) / 2 + placementNudge;
    const cy = (canvasEl.offsetHeight || 500) / 2 + placementNudge;
    placementNudge = (placementNudge + 24) % 96;

    setLayerDefaultPlacement(layer, cx, cy);
    composeState.layers.push(layer);
    composeState.selectedLayerId = layer.id;
    refreshUI();
  }

  addCurrentBtn.addEventListener("click", () => {
    const result = window.AsciinatorGenerate?.getCurrentResult?.();
    if (!result) return;
    const colorMode = window.AsciinatorGenerate.getColorMode();
    addLayerFromResult(result, colorMode, "ASCII art");
  });

  // Keep the "Add current ASCII" button's enabled
  document.addEventListener("asciinator:tabchange", e => {
    if (e.detail.tab === "compose") {
      const hasResult = !!window.AsciinatorGenerate?.getCurrentResult?.();
      addCurrentBtn.disabled = !hasResult;
    }
  });

  // ---- Upload image directly into Compose ----
  const COMPOSE_UPLOAD_DEFAULTS = {
    cols: 100,
    heightScale: 1,
    pixelate: 0,
    ramp: RAMP_PRESETS.standard,
    densityBias: 1,
    brightness: 0,
    contrast: 0,
    colorMode: true // uploaded photos are more legible as ASCII with color retained
  };

  let isLoadingComposeImage = false;

  async function handleComposeFile(file) {
    if (isLoadingComposeImage) return;
    isLoadingComposeImage = true;
    dropzone.classList.add("is-loading");
    try {
      const img = await loadImageFromFile(file);
      const result = generateAsciiGrid(img, COMPOSE_UPLOAD_DEFAULTS, workCanvas);
      addLayerFromResult(result, COMPOSE_UPLOAD_DEFAULTS.colorMode, file.name.replace(/\.[^.]+$/, "") || "ASCII art");
    } catch (err) {
      console.error(err);
      alert("Could not load that image. Try a different file.");
    } finally {
      isLoadingComposeImage = false;
      dropzone.classList.remove("is-loading");
    }
  }

  wireDropzone(dropzone, fileInput, handleComposeFile);

  // ---------------------------------------------------------------------
  // Background panel
  // ---------------------------------------------------------------------

  function applyComposeBackground() {
    viewport.classList.toggle("bg-solid", composeState.bgMode === "solid");
    viewport.style.backgroundColor = composeState.bgMode === "solid" ? composeState.bgColor : "";
  }

  bgModeBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      composeState.bgMode = btn.dataset.bg;
      bgModeBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      bgColorRow.hidden = composeState.bgMode !== "solid";
      applyComposeBackground();
    });
  });

  bgColorInput.addEventListener("input", () => {
    composeState.bgColor = bgColorInput.value;
    applyComposeBackground();
  });

  blendModeSelect.addEventListener("change", () => {
    composeState.blendMode = blendModeSelect.value;
    canvasEl.style.mixBlendMode = composeState.blendMode === "normal" ? "" : composeState.blendMode;
  });

  // ---------------------------------------------------------------------
  // Reset section (Elements panel-level reset -- resets ALL layer transforms)
  // ---------------------------------------------------------------------

  $("reset-elements").addEventListener("click", () => {
    composeState.layers.forEach(resetLayerTransform);
    refreshUI();
  });

  $("reset-compose-background").addEventListener("click", () => {
    composeState.bgMode = "transparent";
    composeState.bgColor = "#0d0d0d";
    composeState.blendMode = "normal";
    bgModeBtns.forEach(b => b.classList.toggle("active", b.dataset.bg === "transparent"));
    bgColorRow.hidden = true;
    blendModeSelect.value = "normal";
    canvasEl.style.mixBlendMode = "";
    applyComposeBackground();
  });

  // ---------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------

  resolutionSelect.addEventListener("change", () => {
    composeState.pngScale = parseInt(resolutionSelect.value, 10);
  });

  exportPngBtn.addEventListener("click", () => {
    if (composeState.layers.length === 0) return;

    const canvasW = canvasEl.offsetWidth || 800;
    const canvasH = canvasEl.offsetHeight || 600;

    const outCanvas = compositeComposeCanvas(composeState.layers, canvasW, canvasH, {
      bgMode: composeState.bgMode,
      bgColor: composeState.bgColor,
      blendMode: composeState.blendMode,
      scale: composeState.pngScale,
      ink: getComputedStyle(canvasEl).color // mono text in the theme's color, as on screen
    });

    downloadCanvasPNG(outCanvas, "ascii-composition.png");
  });


  // ---------------------------------------------------------------------
  // Clear canvas (destructive -- confirm first)
  // ---------------------------------------------------------------------

  clearBtn.addEventListener("click", () => {
    if (composeState.layers.length === 0) return;
    const confirmed = confirm("Clear all layers from the canvas? This can't be undone.");
    if (!confirmed) return;
    composeState.layers = [];
    composeState.selectedLayerId = null;
    placementNudge = 0;
    refreshUI();
  });

  // ---------------------------------------------------------------------
  // Zoom
  // ---------------------------------------------------------------------

  function applyComposeZoom() {
    canvasEl.style.transform = `scale(${composeZoom})`;
    canvasEl.style.transformOrigin = "top left";
    zoomPctEl.textContent = `${Math.round(composeZoom * 100)}%`;
  }

  zoomInBtn.addEventListener("click", () => {
    composeZoom = Math.min(4, composeZoom + 0.1);
    applyComposeZoom();
  });
  zoomOutBtn.addEventListener("click", () => {
    composeZoom = Math.max(0.2, composeZoom - 0.1);
    applyComposeZoom();
  });

  // Ctrl/Cmd + scroll (or a trackpad pinch) zooms and a plain scroll pans, as in the Generate tab.
  viewport.addEventListener(
    "wheel",
    e => {
      if (composeState.layers.length === 0 || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const direction = e.deltaY > 0 ? -1 : 1;
      composeZoom = Math.min(4, Math.max(0.2, composeZoom + direction * 0.1));
      applyComposeZoom();
    },
    { passive: false }
  );

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------
  refreshUI();
  applyComposeBackground();
  applyComposeZoom();
})();
