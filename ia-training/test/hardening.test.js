// Tests des corrections apportées au paquet livré (vérifiés contre le comportement observé AVANT correction).
import { test } from 'node:test'; import assert from 'node:assert';
import { readFileSync, rmSync, existsSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createEnv } from './mock-env.js'; import { createPolicy } from '../policy/policy.js'; import { mulberry32, hash32 } from '../policy/rng.js';
import { playPairedMatches } from '../training/match.js'; import { mutate, makeChallengers } from '../training/evolve.js';
import { defaultWeights, validateWeights, parseWeights, serializeWeights } from '../policy/weights.js';
import { ACTION_FEATURE_NAMES, KIND_NAMES, STATE_FEATURE_NAMES } from '../policy/catalog.js'; import { evaluateChallengerAsync } from '../training/promotion.js'; import { runEvolution } from '../training/run.js';

test('catalogue : les poids par défaut contiennent TOUS les noms ; validate échoue s\'il en manque', () => {
  const w = defaultWeights(); validateWeights(w); for (const n of ACTION_FEATURE_NAMES) assert.ok(n in w.action, n); for (const n of KIND_NAMES) assert.ok(n in w.kind); for (const n of STATE_FEATURE_NAMES) assert.ok(n in w.state);
  const bad = structuredClone(w); delete bad.action.preventsLethal; assert.throws(() => validateWeights(bad), /preventsLethal/);
  assert.equal(w.meta.featureCatalogVersion, 1); assert.deepEqual(parseWeights(serializeWeights(w)).action, w.action);
});
test('mutation : poids d\'état gelés quand demandé ; les autres bougent ; déterministe', () => {
  const w = defaultWeights(); const m = mutate(w, 0.3, mulberry32(5), { freeze: ['state'] });
  assert.deepEqual(m.state, w.state); assert.notDeepEqual(m.action, w.action); assert.notDeepEqual(m.kind, w.kind);
  assert.deepEqual(mutate(w, 0.3, mulberry32(5)).action, mutate(w, 0.3, mulberry32(5)).action);
  const chs = makeChallengers({ champion: w, lambda: 3, sigma: 0.3, rng: mulberry32(1), freeze: ['state'] }); for (const c of chs) assert.deepEqual(c.state, w.state);
});
test('mutation relative : une petite perturbation ne détruit pas une politique (échelle des poids respectée)', () => {
  const w = defaultWeights(); const m = mutate(w, 0.3, mulberry32(9)); let maxStep = 0; for (const g of ['action', 'kind']) for (const k in w[g]) maxStep = Math.max(maxStep, Math.abs(m[g][k] - w[g][k])); assert.ok(maxStep < 1.5, 'pas max ' + maxStep); // pas ≈ sigma × max(1 ; |poids|)
});
test('graines hachées : appariement équilibré pour deux politiques identiques (2000 graines)', () => {
  const env = createEnv(); const w = { version: 1, action: {}, kind: {}, state: {} }; const mk = (s) => createPolicy(w, { temperature: 0.5, simulate: false, rng: mulberry32(s) });
  const r = playPairedMatches(env, mk, mk, Array.from({ length: 2000 }, (_, i) => i + 1)); const f = r.aWins / r.total; assert.ok(Math.abs(f - 0.5) < 0.025, 'A=' + f.toFixed(4));
  assert.notEqual(hash32(1), hash32(2)); assert.equal(hash32(7), hash32(7));
});
test('evaluateChallengerAsync : arrêt séquentiel avec playBatch asynchrone', async () => {
  let calls = 0; const bad = await evaluateChallengerAsync({ targetGames: 500, minGames: 150, batchSize: 20, playBatch: async () => { calls++; return { aWins: 1, bWins: 19, draws: 0 }; } });
  assert.equal(bad.promote, false); assert.equal(bad.earlyStop, true); assert.ok(calls < 25);
  const good = await evaluateChallengerAsync({ targetGames: 500, minGames: 150, batchSize: 20, playBatch: async () => ({ aWins: 19, bWins: 1, draws: 0 }) }); assert.equal(good.promote, true);
});
test('run.js : configuration impossible refusée (gamesPerEval < minGamesForPromotion)', async () => {
  await assert.rejects(() => runEvolution({ envModulePath: './test/mock-env.js', gamesPerEval: 100, minGamesForPromotion: 150 }), /configuration impossible/);
});
test('run.js de bout en bout (workers) : un champion mauvais est amélioré, poids d\'état intacts, fichiers écrits', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'evo-')); const bad = defaultWeights(); bad.action.dealsDamage = -0.8; bad.action.isRemoval = -0.4; bad.action.targetsOpponent = -0.4; bad.kind.castSpell = -0.5;
  const { writeFileSync } = await import('node:fs'); writeFileSync(join(dir, 'champion.json'), serializeWeights(bad));
  const logs = []; const res = await runEvolution({ envModulePath: './test/mock-env.js', championPath: join(dir, 'champion.json'), historyPath: join(dir, 'h.jsonl'), archivePath: join(dir, 'a.json'),
    generations: 8, lambda: 6, screenGames: 60, gamesPerEval: 160, minGamesForPromotion: 100, workers: 4, seed: 11, sigmaInit: 0.5, log: (l) => logs.push(l) });
  assert.ok(res.history.some((h) => h.promotion), 'au moins une promotion : ' + logs.join(' | '));
  assert.deepEqual(res.champion.state, bad.state, 'poids d\'état inchangés (gelés sans simulation)');
  const h = readFileSync(join(dir, 'h.jsonl'), 'utf8').trim().split('\n').map(JSON.parse); assert.equal(h.length, 8); for (const e of h) { assert.ok('sigma' in e && 'screenBestWinrate' in e && 'confirmationGames' in e); }
  for (const e of h.filter((x) => x.promotion)) assert.ok(e.confirmed && e.wilsonLower > 0.5, 'promu seulement après confirmation Wilson > 0,5');
  // règle du 1/5 calculée sur le CRIBLAGE : pas × 1,25 si > 20 % des challengers font mieux que le seuil, sinon × 0,9 (bornes respectées)
  for (let i = 1; i < h.length; i++) { const ratio = h[i].sigma / h[i - 1].sigma; const clipped = h[i].sigma <= 0.3501 || h[i].sigma >= 2.9999; const expected = h[i].successRate > 0.2 ? 1.25 : 0.9; assert.ok(clipped || Math.abs(ratio - expected) < 0.01, `gen ${i + 1}: ratio ${ratio.toFixed(3)} attendu ${expected} (taux de succès ${h[i].successRate})`); }
  const { attackScore, healScore } = { attackScore: res.champion.action.dealsDamage * 2 + res.champion.action.isRemoval + res.champion.action.targetsOpponent + res.champion.kind.castSpell, healScore: res.champion.action.heals + res.champion.kind.activateAbility };
  assert.ok(attackScore > healScore, `attaque ${attackScore.toFixed(2)} > soin ${healScore.toFixed(2)}`); rmSync(dir, { recursive: true, force: true });
});
