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
