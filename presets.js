// Ramp strings ordered dark -> light (first char = darkest/highest ink coverage)
const RAMP_PRESETS = {
  standard: "@%#*+=-:. ",
  blocks: "█▓▒░ ",
  detailed: "$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  minimal: "#*:."
};

function getRandomRamp() {
  // Random picks from the Detailed ramp, kept in its dark -> light order so tones still read right.
  const pool = Array.from(RAMP_PRESETS.detailed.trim());
  const len = 5 + Math.floor(Math.random() * 6); // 5-10 chars, plus the blank at the end
  const picked = new Set();
  while (picked.size < len) picked.add(Math.floor(Math.random() * pool.length));
  return [...picked].sort((a, b) => a - b).map(i => pool[i]).join("") + " ";
}
