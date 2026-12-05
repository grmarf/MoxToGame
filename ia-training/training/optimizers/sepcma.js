import { mulberry32, gaussian } from '../../policy/rng.js';
import { rankShape } from './fitness-shaping.js';
export function createSepCma(opts) {
  const { mean, sigma, rng, bounds, seed } = opts; const lambdaIn = opts.lambda | 0; const n = mean.length;
  if (n <= 0) throw new Error('createSepCma: empty mean'); if (!(sigma > 0)) throw new Error('createSepCma: sigma must be > 0'); if (lambdaIn < 2) throw new Error('createSepCma: lambda must be >= 2');
  const lambda = (lambdaIn % 2 === 0) ? lambdaIn : lambdaIn + 1; const mu = Math.max(1, Math.floor(lambda / 2));
  const w = new Float64Array(mu); let wsum = 0; for (let i = 0; i < mu; i++) { w[i] = Math.log(mu + 0.5) - Math.log(i + 1); wsum += w[i]; } for (let i = 0; i < mu; i++) w[i] /= wsum;
  let mueff = 0; for (let i = 0; i < mu; i++) mueff += w[i] * w[i]; mueff = 1 / mueff;
  const cc = (4 + mueff / n) / (n + 4 + 2 * mueff / n); const cs = (mueff + 2) / (n + mueff + 5); const ds = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (n + 1)) - 1) + cs;
  const c1 = 2 / ((n + 1.3) * (n + 1.3) + mueff); const cmu = Math.min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((n + 2) * (n + 2) + mueff));
  const sep = (n + 2) / 3; const c1sep = Math.min(1, c1 * sep); const cmusep = Math.min(1 - c1sep, cmu * sep); const chiN = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
  const sigmaMinAbs = opts.sigmaMin ?? 1e-8; const sigmaMinRel = opts.sigmaMinRel ?? 1e-4; const sigmaMax = opts.sigmaMax ?? 10 * sigma; const sigmaFloor = Math.max(sigmaMinAbs, sigmaMinRel * sigma);
  const lo = bounds && bounds.lo ? Float64Array.from(bounds.lo) : new Float64Array(n).fill(-Infinity); const hi = bounds && bounds.hi ? Float64Array.from(bounds.hi) : new Float64Array(n).fill(Infinity);
  let m = Float64Array.from(mean); let curSigma = Math.max(sigmaFloor, Math.min(sigmaMax, sigma)); let C = new Float64Array(n).fill(1); let ps = new Float64Array(n); let pc = new Float64Array(n); let gen = 0;
  let rngSeed; let rngFn; let rngCalls = 0;
  if (seed !== undefined) { rngSeed = seed | 0; rngFn = mulberry32(rngSeed); } else if (typeof rng === 'function') { rngSeed = 0; rngFn = rng; } else throw new Error('createSepCma: provide seed or rng');
  function draw() { rngCalls++; return rngFn(); }
  let pending = null;
  function ask() {
    if (pending) throw new Error('ask() called twice without tell()');
    const half = lambda >>> 1; const zs = new Float64Array(half * n); for (let i = 0; i < half * n; i++) zs[i] = gaussian(draw);
    const sols = new Array(lambda);
    for (let i = 0; i < half; i++) { const a = new Float64Array(n); const b = new Float64Array(n);
      for (let j = 0; j < n; j++) { const s = Math.sqrt(C[j]); const z = zs[i * n + j]; let xa = m[j] + curSigma * s * z; let xb = m[j] - curSigma * s * z;
        if (xa < lo[j]) xa = lo[j]; if (xa > hi[j]) xa = hi[j]; if (xb < lo[j]) xb = lo[j]; if (xb > hi[j]) xb = hi[j]; a[j] = xa; b[j] = xb; }
      sols[i] = a; sols[half + i] = b; }
    pending = { solutions: sols, m: Float64Array.from(m), sigma: curSigma, C: Float64Array.from(C) }; return sols;
  }
  function tell(solutions, fitnesses) {
    if (!pending) throw new Error('tell() called without matching ask()');
    if (!Array.isArray(solutions) || solutions.length !== lambda) throw new Error(`tell: expected ${lambda} solutions`);
    if (!Array.isArray(fitnesses) || fitnesses.length !== lambda) throw new Error(`tell: expected ${lambda} fitnesses`);
    const oldM = pending.m; const oldSigma = pending.sigma; const oldC = pending.C; const { weights: wShape } = rankShape(fitnesses, mu);
    const newM = new Float64Array(n); for (let k = 0; k < lambda; k++) { const wk = wShape[k]; if (wk === 0) continue; const s = solutions[k]; for (let j = 0; j < n; j++) newM[j] += wk * s[j]; }
    const diff = new Float64Array(n); for (let j = 0; j < n; j++) diff[j] = (newM[j] - oldM[j]) / oldSigma;
    const psCoef = Math.sqrt(cs * (2 - cs) * mueff); for (let j = 0; j < n; j++) ps[j] = (1 - cs) * ps[j] + psCoef * diff[j] / Math.sqrt(oldC[j]);
    let psNorm = 0; for (let j = 0; j < n; j++) psNorm += ps[j] * ps[j]; psNorm = Math.sqrt(psNorm);
    const genFactor = Math.sqrt(1 - Math.pow(1 - cs, 2 * (gen + 1))); const hSig = (psNorm / genFactor) < ((1.4 + 2 / (n + 1)) * chiN) ? 1 : 0;
    const pcCoef = hSig * Math.sqrt(cc * (2 - cc) * mueff); for (let j = 0; j < n; j++) pc[j] = (1 - cc) * pc[j] + pcCoef * diff[j];
    const weightedY2 = new Float64Array(n); for (let k = 0; k < lambda; k++) { const wk = wShape[k]; if (wk === 0) continue; const s = solutions[k]; for (let j = 0; j < n; j++) { const yij = (s[j] - oldM[j]) / oldSigma; weightedY2[j] += wk * yij * yij; } }
    for (let j = 0; j < n; j++) { let cj = (1 - c1sep - cmusep) * oldC[j] + c1sep * pc[j] * pc[j] + cmusep * weightedY2[j]; if (!(cj > 1e-12)) cj = 1e-12; if (cj > 1e12) cj = 1e12; C[j] = cj; }
    let ns = oldSigma * Math.exp((cs / ds) * (psNorm / chiN - 1)); if (!(ns > 0) || !isFinite(ns)) ns = oldSigma; ns = Math.max(sigmaFloor, Math.min(sigmaMax, ns));
    m = newM; curSigma = ns; gen++; pending = null;
  }
  function meanVec() { return Float64Array.from(m); } function getSigma() { return curSigma; }
  function state() { if (pending) throw new Error('state(): cannot serialize mid ask/tell');
    return { version: 1, n, lambda, mu, weights: Array.from(w), mueff, cc, cs, ds, c1sep, cmusep, chiN, sigmaFloor, sigmaMax, m: Array.from(m), sigma: curSigma, C: Array.from(C), ps: Array.from(ps), pc: Array.from(pc), gen, rngSeed, rngCalls }; }
  function restore(json) { const s = typeof json === 'string' ? JSON.parse(json) : json; if (!s || s.version !== 1) throw new Error('restore: bad version'); if (s.n !== n || s.lambda !== lambda) throw new Error('restore: dimension/lambda mismatch');
    for (let i = 0; i < mu; i++) w[i] = s.weights[i]; m = new Float64Array(s.m); curSigma = s.sigma; C = new Float64Array(s.C); ps = new Float64Array(s.ps); pc = new Float64Array(s.pc); gen = s.gen;
    rngSeed = s.rngSeed | 0; rngFn = mulberry32(rngSeed); for (let i = 0; i < s.rngCalls; i++) rngFn(); rngCalls = s.rngCalls; pending = null; }
  return { ask, tell, mean: meanVec, sigma: getSigma, state, restore, get dimension() { return n; }, get lambda() { return lambda; }, get mu() { return mu; }, get learningRates() { return { cc, cs, ds, c1: c1sep, cmu: cmusep, mueff, chiN }; }, get generation() { return gen; } };
}
