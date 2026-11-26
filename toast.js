// Toast notifications: small dismissible messages stacked top-center.
// Exposed globally as window.GlyphToast so both app.js and composeApp.js
// can trigger it without a load-order dependency on each other.

(() => {
  const container = document.getElementById("toast-container");

  const DOWNLOAD_ICON_SVG =
    `<svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  function show(message) {
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast";

    const icon = document.createElement("span");
    icon.className = "toast-icon";
    icon.innerHTML = DOWNLOAD_ICON_SVG;

    const text = document.createElement("span");
    text.className = "toast-text";
    text.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Dismiss");
    closeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    closeBtn.addEventListener("click", () => dismiss(toast));

    toast.appendChild(icon);
    toast.appendChild(text);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("visible"));
    setTimeout(() => dismiss(toast), 4000);
  }

  function dismiss(toast) {
    toast.classList.remove("visible");
    toast.classList.add("leaving");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
  }

  window.GlyphToast = { show };
})();