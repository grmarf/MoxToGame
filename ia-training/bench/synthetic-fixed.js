import { mulberry32, gaussian, hash32 } from '../policy/rng.js';
import { createSepCma } from '../training/optimizers/sepcma.js';
function sigmoid(z) { if (z > 40) return 1; if (z < -40) return 0; return 1 / (1 + Math.exp(-z)); }
function dot2(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; }
function mkStar(n, seedV, norm = 10) { const rng = mulberry32(seedV); const xs = new Float64Array(n); for (let i = 0; i < n; i++) xs[i] = gaussian(rng); let nn = 0; for (let i = 0; i < n; i++) nn += xs[i] * xs[i]; nn = Math.sqrt(nn); for (let i = 0; i < n; i++) xs[i] = (xs[i] / nn) * norm; return xs; }
// Banc CORRIGÉ : p(x) = sigmoid(gain·(D0 − d²)), D0 = d²(x0), donc p(x0) = 0,5 (duel équitable au départ) ; gain choisi pour que p = 0,9 après réduction de `reduce`·D0.
function makeSphere(n = 53, reduce = 0.5) { const xStar = mkStar(n, 0xC0FFEE); const D0 = dot2(new Float64Array(n), xStar); const gain = Math.log(9) / (reduce * D0); return { name: 'sphere', n, trueP: (x) => sigmoid(gain * (D0 - dot2(x, xStar))) }; }
function makeNeedle(n = 53, activeDims = 3, reduce = 0.7) { const rng = mulberry32(0xBEEF); const pool = Array.from({ length: n }, (_, i) => i); const active = []; const xStar = new Float64Array(n); for (let i = 0; i < activeDims; i++) { const idx = pool.splice(Math.floor(rng() * pool.length), 1)[0]; active.push(idx); xStar[idx] = 3 + 2 * (rng() - 0.5); }
  let D0 = 0; for (const i of active) D0 += xStar[i] * xStar[i]; const gain = Math.log(9) / (reduce * D0); return { name: 'needle', n, active, trueP: (x) => { let d2 = 0; for (const i of active) { const d = x[i] - xStar[i]; d2 += d * d; } return sigmoid(gain * (D0 - d2)); } }; }
function makeDrift(n = 53, reduce = 0.5, driftStd = 0.02) { const xStar = mkStar(n, 0xC0FFEE); const D0 = dot2(new Float64Array(n), xStar); const gain = Math.log(9) / (reduce * D0); const driftRng = mulberry32(0xD81F7);
  return { name: 'drift', n, trueP: (x) => sigmoid(gain * (D0 - dot2(x, xStar))), advance() { for (let i = 0; i < n; i++) xStar[i] += driftStd * gaussian(driftRng); } }; }
function makeEvaluate(problem, gamesPerCand = 20, seedsPerGen = 5) { const gamesPerSeed = Math.max(1, Math.round(gamesPerCand / seedsPerGen));
  return async function evaluate(candidates, seeds) { const k = seeds.length; const fitness = new Array(candidates.length); let games = 0;
    for (let c = 0; c < candidates.length; c++) { const p = problem.trueP(candidates[c]); let wins = 0; for (const s of seeds) { const r = mulberry32(s >>> 0); for (let g = 0; g < gamesPerSeed; g++) { if (r() < p) wins++; games++; } } fitness[c] = wins / (k * gamesPerSeed); }
    return { fitness, games }; }; }
async function runSepCmaVector({ x0, evaluate, problem, maxGames, seed, lambda, sigma }) { const n = x0.length; const cma = createSepCma({ mean: x0, sigma, lambda, seed, bounds: { lo: new Float64Array(n).fill(-1e3), hi: new Float64Array(n).fill(1e3) } }); let gamesUsed = 0; let gen = 0; let bestP = problem.trueP(x0); let reachedAt = bestP >= 0.9 ? 0 : null;
  while (gamesUsed < maxGames) { const seeds = []; for (let i = 0; i < 5; i++) seeds.push(hash32((seed + gen * 0x9E3779B1 + i) | 0)); const sols = cma.ask(); const { fitness, games } = await evaluate(sols, seeds); gamesUsed += games; cma.tell(sols, fitness); gen++; const pMean = problem.trueP(cma.mean()); if (pMean > bestP) bestP = pMean; if (bestP >= 0.9 && reachedAt === null) reachedAt = gamesUsed; if (problem.advance) problem.advance(); }
  return { bestP, reachedAt, gamesUsed, gen }; }
async function runOnePlusLambdaVector({ x0, evaluate, problem, maxGames, seed, lambda, sigma }) { const n = x0.length; const rng = mulberry32(seed | 0); let x = Float64Array.from(x0); let sig = sigma; const sigFloor = 1e-4 * sigma; const sigCap = 10 * sigma; const lam = (lambda % 2 === 0) ? lambda : lambda + 1; let gamesUsed = 0; let gen = 0; let bestP = problem.trueP(x); let reachedAt = bestP >= 0.9 ? 0 : null;
  while (gamesUsed < maxGames) { const seeds = []; for (let i = 0; i < 5; i++) seeds.push(hash32((seed + gen * 0x9E3779B1 + i) | 0)); const pop = [x];
    for (let i = 0; i < lam / 2; i++) { const z = new Float64Array(n); for (let j = 0; j < n; j++) z[j] = gaussian(rng); const a = new Float64Array(n), b = new Float64Array(n); for (let j = 0; j < n; j++) { a[j] = x[j] + sig * z[j]; b[j] = x[j] - sig * z[j]; } pop.push(a, b); }
    const { fitness, games } = await evaluate(pop, seeds); gamesUsed += games; gen++; let bestIdx = 0; for (let i = 1; i < fitness.length; i++) if (fitness[i] > fitness[bestIdx]) bestIdx = i;
    if (bestIdx !== 0) { x = pop[bestIdx]; sig = Math.min(sigCap, sig * 1.2); } else { sig = Math.max(sigFloor, sig * 0.85); }
    const pCur = problem.trueP(x); if (pCur > bestP) bestP = pCur; if (bestP >= 0.9 && reachedAt === null) reachedAt = gamesUsed; if (problem.advance) problem.advance(); }
  return { bestP, reachedAt, gamesUsed, gen }; }
function median(arr) { const s = arr.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; } function minOf(arr) { return Math.min(...arr); } function maxOf(arr) { return Math.max(...arr); }
async function main() {
  const args = process.argv.slice(2).reduce((acc, a) => { const [k, v] = a.replace(/^--/, '').split('='); acc[k] = v === undefined ? true : Number(v); return acc; }, {});
  const budget = args.budget ?? 8000; const nSeeds = args.seeds ?? 10; const n = 53; const lambda = 16; const sigma = 0.5; const gamesPerCand = 20;
  const problems = [makeSphere(n), makeNeedle(n), makeDrift(n)]; const results = [];
  for (const prob of problems) { const ev = makeEvaluate(prob, gamesPerCand); const sepRuns = [], opRuns = [];
    for (let s = 0; s < nSeeds; s++) { const seed = 0xA53 + s * 0x9E3779B1; const x0 = new Float64Array(n);
      const mkP = () => (prob.name === 'drift' ? makeDrift(n) : prob.name === 'sphere' ? makeSphere(n) : makeNeedle(n));
      const p1 = mkP(); const p2 = mkP();   // instance NEUVE pour chacun (le banc livré partageait l'état de dérive de sep-CMA entre les graines)
      const r1 = await runSepCmaVector({ x0, evaluate: makeEvaluate(p1, gamesPerCand), problem: p1, maxGames: budget, seed, lambda, sigma });
      const r2 = await runOnePlusLambdaVector({ x0, evaluate: makeEvaluate(p2, gamesPerCand), problem: p2, maxGames: budget, seed, lambda, sigma });
      sepRuns.push(r1); opRuns.push(r2); }
    results.push({ prob, sepRuns, opRuns }); }
  function fmt(x) { return Number.isFinite(x) ? String(Math.round(x)) : '–'; }
  console.log(`\nBudget=${budget} parties  ·  ${nSeeds} graines  ·  n=${n} λ=${lambda} σ=${sigma}`);
  for (const { prob, sepRuns, opRuns } of results) { console.log(`== ${prob.name} ==`); console.log('  alg            reach-median  reach-min  reach-max  bestP-median  bestP-min  bestP-max');
    for (const [label, runs] of [['sep-CMA', sepRuns], ['(1+λ)-ES', opRuns]]) { const reached = runs.map(r => r.reachedAt).filter(v => v != null); const bests = runs.map(r => r.bestP);
      const reachMed = reached.length ? median(reached) : (budget + 1); const reachMin = reached.length ? minOf(reached) : (budget + 1); const reachMax = reached.length ? maxOf(reached) : (budget + 1);
      console.log(`  ${label.padEnd(12)}  ${fmt(reachMed).padStart(12)}  ${fmt(reachMin).padStart(9)}  ${fmt(reachMax).padStart(9)}  ${median(bests).toFixed(3).padStart(12)}  ${minOf(bests).toFixed(3).padStart(9)}  ${maxOf(bests).toFixed(3).padStart(9)}`); } console.log(''); }
}
main().catch((e) => { console.error(e); process.exit(1); });
