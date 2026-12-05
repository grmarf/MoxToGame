// training/run.js — orchestration (Node 22) : ES (1+λ) en deux étapes avec workers.
//  1. CRIBLAGE : λ challengers jouent `screenGames` parties contre le champion (graines S1) ; on retient le meilleur s'il fait > 50 %.
//  2. CONFIRMATION : le retenu rejoue sur des graines FRAÎCHES S2, avec test séquentiel (Wilson) ; il n'est promu que s'il passe CE test
//     (le meilleur de λ choisi sur l'échantillon S1 ne peut pas être promu sur S1 : biais du « gagnant de la loterie »).
//  3. ANTI-DÉRIVE : le promu doit aussi faire ≥ `archiveFloor` contre un ancien champion tiré au sort.
//  Pas de mutation : règle du 1/5 (succès → pas ×1,5 ; échec → pas ×0,9).
import { Worker } from 'node:worker_threads';
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mulberry32, hash32 } from '../policy/rng.js';
import { defaultWeights, parseWeights, serializeWeights, mergeWithDefaults } from '../policy/weights.js';
import { makeChallengers } from './evolve.js';
import { evaluateChallengerAsync, wilsonLower, wilsonUpper } from './promotion.js';

async function loadChampion(path) { if (!existsSync(path)) return defaultWeights(); return parseWeights(await readFile(path, 'utf8')); }
async function loadArchive(path) { if (!existsSync(path)) return []; try { const a = JSON.parse(await readFile(path, 'utf8')); return Array.isArray(a) ? a.map(mergeWithDefaults) : []; } catch { return []; } }
function runWorker(payload) { return new Promise((res, rej) => { const w = new Worker(new URL('./worker.js', import.meta.url), { workerData: payload }); let done = false;
  w.once('message', (m) => { done = true; res(m); }); w.once('error', (e) => { if (!done) rej(e); }); w.once('exit', (c) => { if (!done && c !== 0) rej(new Error('worker-exit-' + c)); }); }); }
async function runPool(tasks, n) { const out = new Array(tasks.length); let next = 0;
  const loop = async () => { for (;;) { const i = next++; if (i >= tasks.length) return; try { out[i] = await runWorker(tasks[i]); } catch (e) { out[i] = { error: String(e?.message || e) }; } } };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, loop)); return out; }
function sliceSeeds(base, count, parts) { const per = Math.max(1, Math.ceil(count / parts)); const out = []; for (let w = 0; w < parts; w++) { const s = []; for (let i = 0; i < per; i++) { const k = w * per + i; if (k >= count) break; s.push(hash32(base + k) % 1000000000); } if (s.length) out.push(s); } return out; }
const sum = (rs) => rs.reduce((a, r) => (r && !r.error ? { aWins: a.aWins + r.aWins, bWins: a.bWins + r.bWins, draws: a.draws + r.draws } : a), { aWins: 0, bWins: 0, draws: 0 });
const wr = (r) => { const t = r.aWins + r.bWins + r.draws; return t ? (r.aWins + r.draws * 0.5) / t : 0; };

// `games` parties (= games/2 graines × 2 camps) de A contre B, sur des graines dérivées de `base`.
async function playGames({ A, B, games, base, o }) {
  const slices = sliceSeeds(base, Math.max(1, Math.ceil(games / 2)), o.workers);
  const tasks = slices.map((seeds) => ({ envModulePath: o.envUrl, envFactory: o.envFactory, weightsA: A, weightsB: B, seeds, options: { temperature: o.temperature, simulate: o.simulate, maxSteps: 5000 } }));
  const results = await runPool(tasks, o.workers); const errors = results.filter((r) => r?.error); if (errors.length === results.length) throw new Error('tous les workers ont échoué : ' + errors[0].error);
  return sum(results);
}

export async function runEvolution(opts = {}) {
  const o = { envModulePath: '', envFactory: 'createEnv', championPath: 'champion.json', historyPath: 'history.jsonl', archivePath: 'archive.json', generations: 20, lambda: 6, screenGames: 80, gamesPerEval: 300,
    minGamesForPromotion: 150, workers: 8, seed: 1, sigmaInit: 0.5, sigmaMin: 0.35, sigmaMax: 3, temperature: 0.1, archiveMax: 5, successThreshold: 0.55, archiveFloor: 0.45, archiveGames: 80, simulate: false, freezeState: null, mateForCrossover: true, log: console.log, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) };
  if (!o.envModulePath) throw new Error('runEvolution: envModulePath requis');
  if (o.gamesPerEval < o.minGamesForPromotion) throw new Error(`configuration impossible : gamesPerEval (${o.gamesPerEval}) < minGamesForPromotion (${o.minGamesForPromotion}) — aucune promotion ne serait possible`);
  const freeze = (o.freezeState ?? !o.simulate) ? ['state'] : []; // sans simulation, les poids d'état n'ont aucune pression de sélection
  o.envUrl = pathToFileURL(resolve(o.envModulePath)).href;
  const rng = mulberry32(o.seed >>> 0);
  let champion = await loadChampion(o.championPath); let archive = await loadArchive(o.archivePath); let sigma = o.sigmaInit; const history = [];
  for (let gen = 0; gen < o.generations; gen++) {
    const mate = o.mateForCrossover && archive.length ? archive[Math.floor(rng() * archive.length)] : null;
    const challengers = makeChallengers({ champion, lambda: o.lambda, sigma, rng, mateWeights: mate, crossoverRate: mate ? 0.3 : 0, freeze });
    const g0 = hash32(o.seed * 7919 + gen * 104729);
    // 1. criblage (graines S1)
    const screen = []; for (let i = 0; i < challengers.length; i++) screen.push(await playGames({ A: challengers[i], B: champion, games: o.screenGames, base: g0 + i * 1000, o }));
    let bestI = 0; for (let i = 1; i < screen.length; i++) if (wr(screen[i]) > wr(screen[bestI])) bestI = i;
    const bestScreen = wr(screen[bestI]); let confirmation = null; let promoted = false; let archiveWr = null;
    // 2. confirmation sur graines fraîches S2 (test séquentiel)
    if (bestScreen > 0.5) {
      let k = 0; const S2 = hash32(g0 ^ 0x5bd1e995);
      confirmation = await evaluateChallengerAsync({ targetGames: o.gamesPerEval, minGames: o.minGamesForPromotion, batchSize: Math.max(20, Math.ceil(o.gamesPerEval / 4)),
        playBatch: (n) => playGames({ A: challengers[bestI], B: champion, games: n, base: S2 + 500 * k++, o }) });
      // 3. anti-dérive
      if (confirmation.promote) {
        if (archive.length) { const target = archive[Math.floor(rng() * archive.length)]; archiveWr = wr(await playGames({ A: challengers[bestI], B: target, games: o.archiveGames, base: hash32(g0 ^ 0xA5A5A5), o })); }
        if (archiveWr === null || archiveWr >= o.archiveFloor) { archive.push(champion); if (archive.length > o.archiveMax) archive.shift(); champion = challengers[bestI]; champion.meta = { ...champion.meta, winrate: wr(confirmation) }; promoted = true; }
      }
    }
    // Règle du 1/5 calculée sur le CRIBLAGE (part de challengers meilleurs que le champion), PAS sur les promotions confirmées : avec une promotion
    // exigeant une victoire significative, de petits pas ne donnent jamais d'écart détectable → « échec » → pas encore plus petit → blocage.
    const successRate = screen.filter((r) => wr(r) > o.successThreshold).length / screen.length;
    sigma = successRate > 0.2 ? Math.min(o.sigmaMax, sigma * 1.25) : Math.max(o.sigmaMin, sigma * 0.9);
    const entry = { generation: gen + 1, sigma: +sigma.toFixed(4), challengers: challengers.length, screenBestWinrate: +bestScreen.toFixed(3), confirmed: !!confirmation, confirmationGames: confirmation?.total ?? 0,
      confirmationWinrate: confirmation ? +wr(confirmation).toFixed(3) : null, wilsonLower: confirmation ? +confirmation.lower.toFixed(3) : null, earlyStop: confirmation?.earlyStop ?? null, archiveWinrate: archiveWr, promotion: promoted, championGeneration: champion.meta?.generation ?? 0 };
    entry.successRate = +successRate.toFixed(2); history.push(entry); await appendFile(o.historyPath, JSON.stringify(entry) + '\n'); await writeFile(o.championPath, serializeWeights(champion)); await writeFile(o.archivePath, JSON.stringify(archive, null, 2));
    o.log(`gen ${entry.generation}: pas=${entry.sigma} criblage=${entry.screenBestWinrate} confirmation=${entry.confirmationWinrate ?? '-'} (${entry.confirmationGames} p., Wilson≥${entry.wilsonLower ?? '-'}) promotion=${promoted}`);
  }
  return { champion, history, archive };
}

// CLI : node training/run.js --env ./env.js [--champion champion.json] [--workers 8] [--generations 20] [--lambda 6] [--games 300] [--screen 80] [--seed 1] [--sigma 0.3] [--min-games 150] [--simulate]
function parseArgs(argv) { const o = {}; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) continue; const key = a.slice(2); const nxt = argv[i + 1]; if (nxt === undefined || nxt.startsWith('--')) o[key] = true; else { o[key] = /^-?\d+(\.\d+)?$/.test(nxt) ? Number(nxt) : nxt; i++; } } return o; }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = parseArgs(process.argv.slice(2)); if (!a.env) { console.error('usage: node training/run.js --env <module.js> [--champion f] [--workers n] [--generations n] [--lambda n] [--games n] [--screen n] [--seed n] [--sigma x] [--min-games n] [--simulate]'); process.exit(1); }
  runEvolution({ envModulePath: a.env, championPath: a.champion, historyPath: a.history, archivePath: a.archive, workers: a.workers, generations: a.generations, lambda: a.lambda, gamesPerEval: a.games, screenGames: a.screen, seed: a.seed, sigmaInit: a.sigma, minGamesForPromotion: a['min-games'], simulate: !!a.simulate, temperature: a.temperature })
    .catch((e) => { console.error(e.message || e); process.exit(1); });
}
