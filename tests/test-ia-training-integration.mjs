import assert from 'node:assert/strict';
import { createEnv } from '../src/ai/game-env.js';
import { createPolicy } from '../ia-training/policy/policy.js';
import { defaultWeights } from '../ia-training/policy/weights.js';
import { mulberry32 } from '../ia-training/policy/rng.js';
import { playPairedMatches } from '../ia-training/training/match.js';

const makePolicy = (seed) => createPolicy(defaultWeights(), {
  temperature: 0,
  simulate: false,
  rng: mulberry32(seed),
});

const env = createEnv({ maxTurns: 12, maxSteps: 2500, recordHistory: false });
const result = playPairedMatches(
  env,
  (seed) => makePolicy(seed),
  (seed) => makePolicy(seed),
  [1, 2],
  { maxSteps: 2500 },
);

assert.equal(result.total, 4, 'deux graines appariées doivent produire quatre parties');
assert.ok(result.turns > 0, 'le moteur doit avancer au moins un tour');
assert.equal(env.stats().illegalActions, 0, 'la politique doit rester dans les actions légales');
env.dispose();

console.log(`OK intégration ia-training ↔ MoxToGame : ${result.total} parties, ${result.turns} tours cumulés`);
