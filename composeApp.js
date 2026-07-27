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

  function renderElementsList() {
    elementsList.innerHTML = "";
    elementsEmptyNote.hidden = composeState.layers.length > 0;

    // Show topmost layer first in the list (common layer-panel convention), so index numbering reflects visual stacking from top down.
    const topDown = [...composeState.layers].reverse();

    topDown.forEach((layer, displayIdx) => {
      const li = document.createElement("li");
      li.className = "element-row" + (layer.id === composeState.selectedLayerId ? " selected" : "");
      li.dataset.layerId = layer.id;

      const thumbGrid = layer.asciiResult.grid;
      const thumbText = thumbGrid.map(row => row.map(c => c.char).join("")).join("\n");

      li.innerHTML = `
        <span class="element-index">${displayIdx + 1}</span>
        <span class="element-thumb"><pre>${escapeHtml(thumbText)}</pre></span>
        <span class="element-info">
          <span class="element-name">${escapeHtml(layer.name)}</span>
          <span class="element-dims">${Math.round(layer.width)} × ${Math.round(layer.height)}</span>
        </span>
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
  }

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
      el.style.left = `${layer.x - layer.width / 2}px`;
      el.style.top = `${layer.y - layer.height / 2}px`;
      el.style.width = `${layer.width}px`;
      el.style.height = `${layer.height}px`;
      el.style.transform = `rotate(${layer.rotation}deg)`;

      const pre = document.createElement("pre");
      // Scale the baked natural-size text block to fill the layer's current
      // width/height -- mirrors the ctx.scale() approach used at export time.
      const scaleX = layer.width / layer.naturalWidth;
      const scaleY = layer.height / layer.naturalHeight;
      pre.style.width = `${layer.naturalWidth}px`;
      pre.style.height = `${layer.naturalHeight}px`;
      pre.style.transform = `scale(${scaleX}, ${scaleY})`;

      if (layer.colorMode) {
        // Colored layers need per-char spans; reuse renderAsciiToDOM's
        // batching logic for consistency with Generate's preview.
        renderAsciiToDOM(layer.asciiResult, pre, true);
      } else {
        pre.textContent = layer.asciiResult.grid.map(row => row.map(c => c.char).join("")).join("\n");
      }

      el.appendChild(pre);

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

  function beginDragListeners() {
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragEnd, { once: true });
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
    if (!el) return;
    el.style.left = `${layer.x - layer.width / 2}px`;
    el.style.top = `${layer.y - layer.height / 2}px`;
    el.style.width = `${layer.width}px`;
    el.style.height = `${layer.height}px`;
    el.style.transform = `rotate(${layer.rotation}deg)`;

    const pre = el.querySelector("pre");
    if (pre) {
      const scaleX = layer.width / layer.naturalWidth;
      const scaleY = layer.height / layer.naturalHeight;
      pre.style.transform = `scale(${scaleX}, ${scaleY})`;
    }
  }

  function onDragEnd() {
    window.removeEventListener("pointermove", onDragMove);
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
    ramp: "@%#*+=-:. ",
    densityBias: 1,
    brightness: 0,
    contrast: 0,
    invert: false,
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

  fileInput.addEventListener("change", e => {
    const file = e.target.files[0];
    if (file) handleComposeFile(file);
    fileInput.value = ""; // allow re-selecting the same file consecutively
  });

  ["dragenter", "dragover"].forEach(evt =>
    dropzone.addEventListener(evt, e => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach(evt =>
    dropzone.addEventListener(evt, e => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    })
  );
  dropzone.addEventListener("drop", e => {
    const file = e.dataTransfer.files[0];
    if (file) handleComposeFile(file);
  });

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
      scale: composeState.pngScale
    });

    outCanvas.toBlob(blob => {
      if (!blob) {
        console.error("PNG export failed: canvas.toBlob returned null");
        alert("PNG export failed.");
        return;
      }
      
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ascii-composition.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      window.GlyphToast?.show("Downloaded ascii-composition.png");
    }, "image/png");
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

  // Scroll-to-zoom on the compose viewport, mirroring the Generate tab's
  viewport.addEventListener(
    "wheel",
    e => {
      if (composeState.layers.length === 0) return; // nothing to zoom with an empty canvas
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
