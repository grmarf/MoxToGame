import { createEnv } from '../test/mock-env.js';
import { createPolicy } from '../policy/policy.js';
import { mulberry32, hash32 } from '../policy/rng.js';
import { playPairedMatches } from '../training/match.js';
import { defaultWeights } from '../policy/weights.js';
import { evaluateChallengerAsync } from '../training/promotion.js';
import { runCma } from '../training/optimizers/run-cma.js';
const env = createEnv();
const bad = defaultWeights(); bad.action.dealsDamage = -0.8; bad.action.isRemoval = -0.4; bad.action.targetsOpponent = -0.4; bad.kind.castSpell = -0.5;
const pol = (w) => (s) => createPolicy(w, { temperature: 0.1, simulate: false, rng: mulberry32(s) });
const wrOf = (r) => (r.aWins + 0.5 * r.draws) / (r.aWins + r.bWins + r.draws);
const score = (c) => c.action.dealsDamage * 2 + c.action.isRemoval + c.action.targetsOpponent + c.kind.castSpell - (c.action.heals + c.kind.activateAbility);
const seedsOf = (base, n) => Array.from({ length: n }, (_, i) => hash32(base + i) % 1e9);
const MAX = 7000; const rows = [];
for (const seed of [11, 12, 13, 14]) {
  let champ = bad; let k = 0; let promos = 0;
  const evaluate = async (cands, seeds) => { const fitness = []; let games = 0; for (const c of cands) { const r = playPairedMatches(env, pol(c), pol(champ), seeds); fitness.push(wrOf(r)); games += r.total; } return { fitness, games }; };
  const confirm = async (cand) => { const res = await evaluateChallengerAsync({ targetGames: 160, minGames: 100, batchSize: 40, playBatch: async (n) => playPairedMatches(env, pol(cand), pol(champ), seedsOf(seed * 100003 + 977 * k++, n / 2)) }); if (res.promote) { champ = cand; promos++; } return res; };
  const out = await runCma({ champion: bad, evaluate, confirm, groups: {}, lambda: 16, sigma: 0.5, seed, maxGames: MAX, confirmEvery: 3, seedsPerGeneration: 10 });
  const final = playPairedMatches(env, pol(out.champion), pol(bad), seedsOf(777000 + seed, 300));
  rows.push({ seed, promos, games: out.gamesUsed, gens: out.generation, score: score(out.champion), wrVsBad: wrOf(final), sigma: out.sigma });
}
for (const r of rows) console.log(`graine ${r.seed}: ${r.promos} promotion(s), ${r.gens} générations, ${r.games} parties ; avantage attaque-soin ${r.score.toFixed(2)} (départ -3.00) ; victoires finales contre le champion de départ ${(100 * r.wrVsBad).toFixed(1)} % ; pas final ${r.sigma.toFixed(3)}`);
