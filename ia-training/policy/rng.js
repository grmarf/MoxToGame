export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function gaussian(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function randInt(rng, n) { return Math.floor(rng() * n); }

// Mélange 32 bits (dérivation de graines indépendantes ; évite les flux corrélés d'un XOR de constantes voisines).
export function hash32(x) {
  x = Math.imul((x ^ (x >>> 16)) >>> 0, 0x45d9f3b);
  x = Math.imul((x ^ (x >>> 16)) >>> 0, 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}
