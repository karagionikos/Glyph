(() => {
  const state = {
    image: null,          // HTMLImageElement | null
    ramp: RAMP_PRESETS.standard,
    densityBias: 1.0,
    width: 120,            // column count
    heightScale: 1.0,
    pixelate: 0,
    brightness: 0,
    contrast: 0,
    colorMode: false,      // false = Mono mix mode, true = Original mix mode
    bgMode: "transparent", // "transparent" | "solid"
    bgColor: "#0a0a0a",
    pngScale: 1            // 1, 2, or 4 -- export resolution multiplier
  };

  const DEFAULTS = { ...state, image: null };

  // ---- DOM refs ----
  const $ = id => document.getElementById(id);

  const fileInput = $("file-input");
  const dropzone = $("dropzone");
  const outputEl = $("ascii-output");
  const emptyEl = $("preview-empty");
  const viewport = $("preview-viewport");
  const workCanvas = $("work-canvas");

  const rampInput = $("ramp-input");
  const densityBiasSlider = $("density-bias");
  const densityBiasVal = $("density-bias-val");

  const widthSlider = $("width-slider");
  const widthVal = $("width-val");
  const heightScaleSlider = $("height-scale-slider");
  const heightScaleVal = $("height-scale-val");
  const pixelateSlider = $("pixelate-slider");
  const pixelateVal = $("pixelate-val");

  const brightnessSlider = $("brightness-slider");
  const brightnessVal = $("brightness-val");
  const contrastSlider = $("contrast-slider");  
  const contrastVal = $("contrast-val");

  const mixModeBtns = document.querySelectorAll("#mix-mode-group .segment-btn");
  const bgModeBtns = document.querySelectorAll("#bg-mode-group .segment-btn");
  const bgColorRow = $("bg-color-row");
  const bgColorInput = $("bg-color-input");
  const resolutionSelect = $("resolution-select");

  const btnReset = $("btn-reset");
  const btnRandomRamp = $("btn-random-ramp");
  const btnThemeLight = $("btn-theme-light");
  const btnThemeDark = $("btn-theme-dark");
  const btnCopy = $("btn-copy");
  const btnAddLayer = $("btn-addlayer");

  const resetRampBtn = $("reset-ramp");
  const resetSamplingBtn = $("reset-sampling");
  const resetToneBtn = $("reset-tone");

  const exportTypeSelect = $("export-type-select");
  const exportActionBtn = $("export-action");

  const zoomPct = $("zoom-pct");
  const zoomInBtn = $("zoom-in");
  const zoomOutBtn = $("zoom-out");

  let currentZoom = 1;
  let lastAsciiResult = null;
  let renderQueued = false;

  // ---- Core render ----
  function render() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderNow();
    });
  }

  // generateAsciiGrid + renderAsciiToDOM are synchronous, so toggling
  // is-computing around them in the same tick would never actually paint --
  // the browser needs a chance to flush styles first.
  const COMPUTING_INDICATOR_THRESHOLD = 200 * 120; // cols * rows, roughly

  function renderNow() {
    if (!state.image) {
      emptyEl.hidden = false;
      outputEl.hidden = true;
      setExportEnabled(false);
      return;
    }

    const { cols, rows } = computeGridSize(state.image, state.width, state.heightScale);
    const showIndicator = cols * rows > COMPUTING_INDICATOR_THRESHOLD;

    const doWork = () => {
      lastAsciiResult = generateAsciiGrid(state.image, {
        cols: state.width,
        heightScale: state.heightScale,
        pixelate: state.pixelate,
        ramp: state.ramp,
        densityBias: state.densityBias,
        brightness: state.brightness,
        contrast: state.contrast,
        colorMode: state.colorMode
      }, workCanvas);

      emptyEl.hidden = true;
      outputEl.hidden = false;
      renderAsciiToDOM(lastAsciiResult, outputEl, state.colorMode);
      applyZoom();
      setExportEnabled(true);

      if (showIndicator) viewport.classList.remove("is-computing");
    };

    if (showIndicator) {
      viewport.classList.add("is-computing");
      // Yield one frame so the opacity dip actually paints before the
      // (blocking) computation runs -- otherwise add+remove happen in the
      // same tick and nothing is ever visible.
      requestAnimationFrame(() => requestAnimationFrame(doWork));
    } else {
      doWork();
    }
  }

  function setExportEnabled(enabled) {
    exportActionBtn.disabled = !enabled;
    btnCopy.disabled = !enabled;
    btnAddLayer.disabled = !enabled;
  }

  function applyZoom() {
    outputEl.style.fontSize = `${12 * currentZoom}px`;
    zoomPct.textContent = `${Math.round(currentZoom * 100)}%`;
  }

  function applyBackground() {
    viewport.classList.toggle("bg-solid", state.bgMode === "solid");
    viewport.style.backgroundColor = state.bgMode === "solid" ? state.bgColor : "";
  }

  // ---- Image loading ----
  let isLoadingImage = false;

  async function handleFile(file) {
    if (isLoadingImage) return; // guard against double-drop / double-select while decoding
    isLoadingImage = true;
    dropzone.classList.add("is-loading");
    dropzone.setAttribute("aria-busy", "true");

    try {
      const img = await loadImageFromFile(file);
      state.image = img;
      renderNow(); // bypass rAF debounce so the very first render is immediate, not delayed a frame
    } catch (err) {
      console.error(err);
      alert("Could not load that image. Try a different file.");
    } finally {
      isLoadingImage = false;
      dropzone.classList.remove("is-loading");
      dropzone.removeAttribute("aria-busy");
    }
  }

  wireDropzone(dropzone, fileInput, handleFile);

  // A file dropped outside the drop boxes would make the browser open it, wiping the app.
  ["dragover", "drop"].forEach(evt =>
    window.addEventListener(evt, e => {
      if (!e.dataTransfer.types.includes("Files") || e.target.closest?.(".dropzone")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "none"; // "can't drop here" cursor
    })
  );

  // ---- Character ramp panel ----
  rampInput.addEventListener("input", () => {
    state.ramp = rampInput.value;
    syncPresetHighlight();
    render();
  });

  document.querySelectorAll(".preset-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.ramp = RAMP_PRESETS[btn.dataset.preset];
      rampInput.value = state.ramp;
      syncPresetHighlight();
      render();
    });
  });

  // Highlights the preset the current ramp matches (none for a custom ramp).
  function syncPresetHighlight() {
    document.querySelectorAll(".preset-btn").forEach(b => b.classList.toggle("active", RAMP_PRESETS[b.dataset.preset] === state.ramp));
  }

  densityBiasSlider.addEventListener("input", () => {
    state.densityBias = parseFloat(densityBiasSlider.value);
    densityBiasVal.textContent = state.densityBias.toFixed(2);
    render();
  });

  btnRandomRamp.addEventListener("click", () => {
    state.ramp = getRandomRamp();
    rampInput.value = state.ramp;
    syncPresetHighlight();
    render();
  });

  // ---- Sampling panel ----
  widthSlider.addEventListener("input", () => {
    state.width = parseInt(widthSlider.value, 10);
    widthVal.textContent = state.width;
    render();
  });

  heightScaleSlider.addEventListener("input", () => {
    state.heightScale = parseFloat(heightScaleSlider.value);
    heightScaleVal.textContent = state.heightScale.toFixed(2);
    render();
  });

  pixelateSlider.addEventListener("input", () => {
    state.pixelate = parseInt(pixelateSlider.value, 10);
    pixelateVal.textContent = state.pixelate;
    render();
  });

  // ---- Tone panel ----
  brightnessSlider.addEventListener("input", () => {
    state.brightness = parseInt(brightnessSlider.value, 10);
    brightnessVal.textContent = state.brightness;
    render();
  });

  contrastSlider.addEventListener("input", () => {
    state.contrast = parseInt(contrastSlider.value, 10);
    contrastVal.textContent = state.contrast;
    render();
  });

  // ---- Tone panel: Mix mode (Mono / Original) ----
  mixModeBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      state.colorMode = btn.dataset.mix === "original";
      mixModeBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      render();
    });
  });

  // ---- Background panel ----
  bgModeBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      state.bgMode = btn.dataset.bg;
      bgModeBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      bgColorRow.hidden = state.bgMode !== "solid";
      applyBackground();
    });
  });

  bgColorInput.addEventListener("input", () => {
    state.bgColor = bgColorInput.value;
    applyBackground();
  });

  // ---- Export panel: PNG resolution ----
    resolutionSelect.addEventListener("change", () => {
    state.pngScale = parseInt(resolutionSelect.value, 10);
  });

  // ---- Brand logo: typewriter intro on page load ----
  (function typeBrandLogo() {
    const target = $("brand-logo-text");
    const text = $("brand-logo").dataset.text || "";
    const sound = $("brand-sound");
    let i = 0;
    const TYPE_SPEED_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150; // reduced motion: the logo appears at once

    function typeNext() {
      if (i >= text.length) {
        if (sound && soundEnabled) {
          sound.currentTime = 0;
          sound.play().catch(() => {});
        }
        return;
      }
      target.textContent += text[i];
      i++;
      setTimeout(typeNext, TYPE_SPEED_MS);
    }

    typeNext();
  })();

  // ---- Global action-click sound ----
  (function setupClickSound() {
    const clickSound = $("click-sound");
    if (!clickSound) return;

    function playClickSound() {
      const instance = clickSound.cloneNode(true);
      instance.volume = clickSound.volume;
      instance.play().catch(() => {});
    }

    document.addEventListener("click", e => {
      if (!soundEnabled || !e.isTrusted) return; // skip clicks made by code, like "Add layer" pressing other buttons
      const actionEl = e.target.closest("button, [role='button']");
      if (!actionEl || actionEl.disabled) return;
      playClickSound();
    });
  })();

  // ---- Sound effects toggle (On/Off pill, like the theme toggle) ----
  const SOUND_STORAGE_KEY = "asciinator-sound-enabled";
  const btnSoundOn = $("btn-sound-on");
  const btnSoundOff = $("btn-sound-off");

  function getInitialSoundEnabled() {
    try {
      const stored = localStorage.getItem(SOUND_STORAGE_KEY);
      if (stored === "on" || stored === "off") return stored === "on";
    } catch (e) {
    }
    return true; // sound on by default
  }

  let soundEnabled = getInitialSoundEnabled();

  function applySoundToggle() {
    btnSoundOn.classList.toggle("active", soundEnabled);
    btnSoundOff.classList.toggle("active", !soundEnabled);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? "on" : "off");
    } catch (e) {
      // Ignore write failures (private browsing / storage disabled).
    }
  }

  btnSoundOn.addEventListener("click", () => { soundEnabled = true; applySoundToggle(); });
  btnSoundOff.addEventListener("click", () => { soundEnabled = false; applySoundToggle(); });

  applySoundToggle();

  // ---- Top bar actions ----
  // ---- Theme toggle (Light/Dark) ----
  const THEME_STORAGE_KEY = "asciinator-theme";
  const rootEl = document.documentElement;

  function getInitialTheme() {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") return stored;
    } catch (e) {
      // localStorage unavailable (e.g. private browsing) -- fall through.
    }
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      return "light";
    }
    return "dark";
  }

  function applyTheme(theme) {
    rootEl.setAttribute("data-theme", theme);
    // Two-pill toggle, like the Generate/Compose tabs: the button matching
    // the current theme gets "active", the other doesn't.
    btnThemeLight.classList.toggle("active", theme === "light");
    btnThemeDark.classList.toggle("active", theme === "dark");
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (e) {
      // Ignore write failures (private browsing / storage disabled).
    }
  }

  btnThemeLight.addEventListener("click", () => applyTheme("light"));
  btnThemeDark.addEventListener("click", () => applyTheme("dark"));

  applyTheme(getInitialTheme());

  btnReset.addEventListener("click", () => {
    Object.assign(state, DEFAULTS, { image: state.image }); // keep loaded image, reset params
    syncControlsFromState();
    render();
  });

  // ---- Section-level resets (Character ramp / Sampling / Tone) ----
  function resetSection(keys) {
    keys.forEach(key => (state[key] = DEFAULTS[key]));
    syncControlsFromState();
    render();
  }

  resetRampBtn.addEventListener("click", () => resetSection(["ramp", "densityBias"]));
  resetSamplingBtn.addEventListener("click", () => resetSection(["width", "heightScale", "pixelate"]));
  resetToneBtn.addEventListener("click", () => resetSection(["brightness", "contrast", "colorMode"]));

  function syncControlsFromState() {
    rampInput.value = state.ramp;
    densityBiasSlider.value = state.densityBias;
    densityBiasVal.textContent = state.densityBias.toFixed(2);
    widthSlider.value = state.width;
    widthVal.textContent = state.width;
    heightScaleSlider.value = state.heightScale;
    heightScaleVal.textContent = state.heightScale.toFixed(2);
    pixelateSlider.value = state.pixelate;
    pixelateVal.textContent = state.pixelate;
    brightnessSlider.value = state.brightness;
    brightnessVal.textContent = state.brightness;
    contrastSlider.value = state.contrast;
    contrastVal.textContent = state.contrast;

    mixModeBtns.forEach(b => b.classList.toggle("active", (b.dataset.mix === "original") === state.colorMode));
    bgModeBtns.forEach(b => b.classList.toggle("active", b.dataset.bg === state.bgMode));
    bgColorRow.hidden = state.bgMode !== "solid";
    bgColorInput.value = state.bgColor;
    resolutionSelect.value = String(state.pngScale);
    applyBackground();
    syncPresetHighlight();
  }

  // ---- Zoom ----
  const ZOOM_MIN = 0.2;
  const ZOOM_MAX = 4;
  const ZOOM_STEP = 0.1;

  function setZoom(next) {
    currentZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    applyZoom();
  }

  zoomInBtn.addEventListener("click", () => setZoom(currentZoom + ZOOM_STEP));
  zoomOutBtn.addEventListener("click", () => setZoom(currentZoom - ZOOM_STEP));

  // Ctrl/Cmd + scroll zooms the preview (a trackpad pinch arrives the same
  // way); a plain scroll pans it. Trackpads and mice report wheel deltaY in
  // very different magnitudes, so zoom moves in fixed steps instead of
  // scaling by the raw delta.
  viewport.addEventListener(
    "wheel",
    e => {
      if (!state.image || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const direction = e.deltaY > 0 ? -1 : 1;
      setZoom(currentZoom + direction * ZOOM_STEP);
    },
    { passive: false }
  );

  // ---- Export ----
  // Shared by both copy entry points: the Export panel's "Copy to
  // clipboard" button and the icon-only copy button in the Preview panel
  // header. Both just copy the current plain-text ASCII result -- keeping
  // one function means their enabled/disabled/error behavior can't drift
  // apart from each other.
  async function copyCurrentResultToClipboard(triggerBtn, flash) {
    if (!lastAsciiResult || triggerBtn.disabled) return;
    triggerBtn.disabled = true;
    try {
      await copyTextToClipboard(asciiGridToText(lastAsciiResult));
      flash();
    } catch (err) {
      console.error(err);
      alert("Clipboard copy failed.");
    } finally {
      triggerBtn.disabled = false;
    }
  }

  // btn-copy is icon-only (no text label to swap), so its "flash" is a
  // brief CSS pulse on the button itself instead of a temporary label.
  btnCopy.addEventListener("click", () => {
    copyCurrentResultToClipboard(btnCopy, () => flashIconButton(btnCopy));
  });

  function flashIconButton(btn) {
    btn.classList.add("flash");
    setTimeout(() => btn.classList.remove("flash"), 900);
  }

  // ---- Export panel: type select drives the single action button's
  // label/behavior, so "Copy to clipboard" / "Download .txt" /
  // "Download .png" all live behind one Download-style button instead of
  // three separate ones.
  const EXPORT_ACTION_LABELS = {
    copy: "Copy to clipboard",
    txt: "Download .txt",
    png: "Download .PNG",
    json: "Download .JSON"
  };

  function syncExportActionLabel() {
    exportActionBtn.textContent = EXPORT_ACTION_LABELS[exportTypeSelect.value];
  }

  exportTypeSelect.addEventListener("change", syncExportActionLabel);
  syncExportActionLabel();

  exportActionBtn.addEventListener("click", () => {
  if (!lastAsciiResult) return;
  switch (exportTypeSelect.value) {
    case "copy":
      copyCurrentResultToClipboard(exportActionBtn, () => {
        exportActionBtn.textContent = "Copied!";
        setTimeout(syncExportActionLabel, 1200); // back to the selected type's label, even after quick repeats
      });
      break;
    case "txt":
      downloadTextFile(asciiGridToText(lastAsciiResult), "ascii-art.txt");
      break;
    case "png":
      exportAsciiToPNG(lastAsciiResult, state.colorMode, "ascii-art.png", {
        bgMode: state.bgMode,
        bgColor: state.bgColor,
        scale: state.pngScale,
        ink: getComputedStyle(outputEl).color // mono text in the theme's color, as in the preview
      });
      break;
    case "json":
      exportAsciiToJSON(lastAsciiResult, "ascii-art.json");
      break;
    }
  });

  // ---- Tabs ----
  const tabBtns = [...document.querySelectorAll(".tab-btn")];

  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const targetTab = btn.dataset.tab;

      tabBtns.forEach(b => {
        const selected = b === btn;
        b.classList.toggle("active", selected);
        b.setAttribute("aria-selected", selected);
        b.tabIndex = selected ? 0 : -1; // Tab enters the tab list once; arrow keys move inside it
      });

      document.querySelectorAll(".tab-panel").forEach(panel => {
        panel.hidden = panel.dataset.tabPanel !== targetTab;
      });

      document.dispatchEvent(new CustomEvent("asciinator:tabchange", { detail: { tab: targetTab } }));
    });
  });

  // ARIA tabs pattern: Left/Right (wrapping), Home and End move to a tab and open it.
  document.querySelector(".tabs").addEventListener("keydown", e => {
    const i = tabBtns.indexOf(document.activeElement);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabBtns.length - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    const btn = tabBtns[(next + tabBtns.length) % tabBtns.length];
    btn.focus();
    btn.click();
  });

  // ---- Toggle buttons: expose the "active" class as aria-pressed ----
  // Presets, segmented controls and the theme/sound pills show their state only
  // through the class, which several places in app.js and composeApp.js set.
  // Mirroring it here keeps all of them right for screen readers.
  (function mirrorPressedState() {
    const sync = btn => btn.setAttribute("aria-pressed", btn.classList.contains("active"));
    const observer = new MutationObserver(records => records.forEach(r => sync(r.target)));
    document.querySelectorAll(".preset-btn, .segment-btn, .theme-toggle-btn").forEach(btn => {
      sync(btn);
      observer.observe(btn, { attributeFilter: ["class"] });
    });
  })();

  // ---- Sidebar overflow cue ----
  // The sidebars hide their scrollbar, so their bottom edge fades (.has-more)
  // while more controls sit below the fold. Watching the panels too catches
  // content changes, like a new layer row or the colour row appearing.
  document.querySelectorAll(".sidebar").forEach(sidebar => {
    const update = () =>
      sidebar.classList.toggle("has-more", sidebar.scrollTop + sidebar.clientHeight < sidebar.scrollHeight - 1);
    const resizeObserver = new ResizeObserver(update);
    [sidebar, ...sidebar.children].forEach(el => resizeObserver.observe(el));
    sidebar.addEventListener("scroll", update, { passive: true });
  });

  // "Add layer" in the Preview header: sends the current Generate result
  // into Compose as a new layer. Rather than duplicating Compose's
  // add-a-layer logic here (which would need to stay in sync with it
  // forever), this just drives the two controls that already do exactly
  // this job -- the Compose tab button and composeApp.js's own "+ Add
  // current ASCII" button -- via real .click() calls, so it goes through
  // the exact same code path a manual click would.
  btnAddLayer.addEventListener("click", () => {
    if (!lastAsciiResult) return;
    const composeTabBtn = document.querySelector('.tab-btn[data-tab="compose"]');
    const addCurrentAsciiBtn = $("btn-add-current-ascii");
    if (!composeTabBtn || !addCurrentAsciiBtn) return;

    composeTabBtn.click(); // switches tab + fires asciinator:tabchange, which
                            // synchronously enables addCurrentAsciiBtn below
    if (!addCurrentAsciiBtn.disabled) addCurrentAsciiBtn.click();
  });

  // ---- Init ----
  syncControlsFromState();
  render();

  // ---- Session timer ----
  (function setupSessionTimer() {
    const timerEl = $("footer-timer");
    if (!timerEl) return;
    
    let elapsedMs = 0;
    let segmentStart = document.hidden ? null : performance.now();
    
    function formatHMS(ms) {
      const totalSeconds = Math.floor(ms / 1000);
      const h = Math.floor(totalSeconds / 3600);
      const m = Math.floor((totalSeconds % 3600) / 60);
      const s = totalSeconds % 60;
      const pad = n => String(n).padStart(2, "0");
      return `${pad(h)}:${pad(m)}:${pad(s)}`;
    }
    
    function currentElapsed() {
      if (segmentStart === null) return elapsedMs;
      return elapsedMs + (performance.now() - segmentStart);
    }
    
    function render() {
      timerEl.textContent = formatHMS(currentElapsed());
    }
    
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
      // Fold the just-finished visible segment into the accumulator, then pause.
      if (segmentStart !== null) {
        elapsedMs += performance.now() - segmentStart;
        segmentStart = null;
      }
      } else {
        // Resume a fresh segment; render immediately so there's no stale display.
        segmentStart = performance.now();
        render();
      }
    });
    
    setInterval(render, 1000);
    render();
  })();

  // ---- Public API for other tabs (Compose) to read the current result ----
  window.AsciinatorGenerate = {
    getCurrentResult() {
      return lastAsciiResult;
    },
    getColorMode() {
      return state.colorMode;
    }
  };
})();
