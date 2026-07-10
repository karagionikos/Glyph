// Ramp strings ordered dark -> light (first char = darkest/highest ink coverage)
const RAMP_PRESETS = {
  standard: "@%#*+=-:. ",
  blocks: "█▓▒░ ",
  detailed: "$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  minimal: "#*:."
};

function getRandomRamp() {
  // Build a plausible dark->light ramp from a pool of common ASCII density characters
  const pool = ["@", "%", "#", "*", "+", "=", "-", ":", ".", "$", "&", "8", "o", "a", "h", "k", "b", "d", "p", "q", "w", "m", "z", "c", "v", "u", "n", "x", "r", "j", "f", "t", "/", "\\", "|", "(", ")", "1", "{", "}", "[", "]", "?", "_", "~", "<", ">", "i", "!", "l", "I", ";", ",", "\"", "^", "`", "'", " "];
  const len = 6 + Math.floor(Math.random() * 6); // 6-11 chars
  const chosen = new Set();
  while (chosen.size < len - 1) {
    chosen.add(pool[Math.floor(Math.random() * pool.length)]);
  }
  return Array.from(chosen).join("") + " ";
}
