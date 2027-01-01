// Small sums shared by the 3D files and the free-flight prototype. None of them use p5's random() or noise(),
// which would alter the simulation
const Maths3D = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const mixColor = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  // From 0 at a to 1 at b, easing in and out
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // A number from 0 to 1 that looks random, but is always the same for the same n
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // Drains a colour: `keep` is how much of its strength stays, and `dim` how bright it ends up
  const dull = (rgb, keep = 0.45, dim = 0.65) => {
    const grey = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
    return rgb.map(v => mix(grey, v, keep) * dim);
  };

  return { clamp, mix, mixColor, smooth, hash, dull };
})();
