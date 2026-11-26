// Handles reading a File into an HTMLImageElement, ready for the ascii engine to sample.

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|svg|gif|bmp|avif)$/i;

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No file provided"));
      return;
    }

    const declaredType = file.type || "";
    const looksLikeImageByType = declaredType.startsWith("image/");
    const looksLikeImageByName = IMAGE_EXTENSIONS.test(file.name || "");
    const declaresNonImageType = declaredType !== "" && !looksLikeImageByType;

    if (declaresNonImageType && !looksLikeImageByName) {
      reject(new Error("Not an image file"));
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to decode image"));
    };
    img.src = url;
  });
}

/** Wires a drop box and its hidden file input to one file handler. */
function wireDropzone(dropzone, fileInput, onFile) {
  fileInput.addEventListener("change", e => {
    const file = e.target.files[0];
    if (file) onFile(file);
    fileInput.value = ""; // allow re-selecting the same file consecutively
  });

  ["dragenter", "dragover"].forEach(evt =>
    dropzone.addEventListener(evt, e => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    })
  );
  dropzone.addEventListener("dragleave", e => {
    // Moving onto the box's own icon or text also fires dragleave; only un-highlight on a real exit.
    if (!dropzone.contains(e.relatedTarget)) dropzone.classList.remove("dragover");
  });
  dropzone.addEventListener("drop", e => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  });
}
