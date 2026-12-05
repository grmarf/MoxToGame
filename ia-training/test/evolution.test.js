import { test } from "node:test"; import assert from "node:assert";
import { createEnv } from "./mock-env.js"; import { createPolicy } from "../policy/policy.js"; import { mulberry32 } from "../policy/rng.js"; import { playPairedMatches } from "../training/match.js"; import { mutate } from "../training/evolve.js"; import { defaultWeights } from "../policy/weights.js";
function randomPolicy(seed) { const rng = mulberry32(seed ^ 0xDEADBEEF); return { choose(obs, actions) { return actions[Math.floor(rng() * actions.length)].id; } }; }
test("evolution beats random policy on mock game", () => {
  const env = createEnv(); const initial = defaultWeights(); for (const g of ["action", "kind", "state"]) for (const k in initial[g]) initial[g][k] = 0;
  let champion = JSON.parse(JSON.stringify(initial)); const rng = mulberry32(1234); const sigma = 1.5; /* pas RELATIF : sigma × max(0,2 ; |poids|) */ const lambda = 6;
  const seedsEval = Array.from({ length: 15 }, (_, i) => 100 + i); const seedsTest = Array.from({ length: 60 }, (_, i) => 10000 + i);
  const before = playPairedMatches(env, (s) => createPolicy(champion, { temperature: 0.05, simulate: false, rng: mulberry32(s) }), randomPolicy, seedsTest);
  const beforeWr = (before.aWins + before.draws * 0.5) / (before.aWins + before.bWins + before.draws);
  for (let g = 0; g < 12; g++) { let best = null; for (let i = 0; i < lambda; i++) { const c = mutate(champion, sigma, rng);
      const r = playPairedMatches(env, (s) => createPolicy(c, { temperature: 0.05, simulate: false, rng: mulberry32(s) }), (s) => createPolicy(champion, { temperature: 0.05, simulate: false, rng: mulberry32(s ^ 0x77) }), seedsEval);
      const total = r.aWins + r.bWins + r.draws; const wr = (r.aWins + r.draws * 0.5) / total; if (!best || wr > best.wr) best = { c, wr }; }
    if (best && best.wr > 0.5) champion = best.c; }
  const after = playPairedMatches(env, (s) => createPolicy(champion, { temperature: 0.05, simulate: false, rng: mulberry32(s) }), randomPolicy, seedsTest);
  const afterWr = (after.aWins + after.draws * 0.5) / (after.aWins + after.bWins + after.draws);
  assert.ok(afterWr > 0.55, `expected >0.55 after evolution, got ${afterWr} (before=${beforeWr})`);
  const attackScore = (champion.action.dealsDamage || 0) * 2 + (champion.action.isRemoval || 0) * 1 + (champion.action.targetsOpponent || 0) * 1 + (champion.kind.castSpell || 0);
  const healScore = (champion.action.heals || 0) * 1 + (champion.kind.activateAbility || 0); assert.ok(attackScore > healScore, `attack(${attackScore}) > heal(${healScore})`); });
test("mutate preserves shape and is deterministic", () => { const w = defaultWeights(); const m1 = mutate(w, 0.3, mulberry32(7)); const m2 = mutate(w, 0.3, mulberry32(7)); assert.deepEqual(m1.action, m2.action); assert.deepEqual(m1.kind, m2.kind); assert.notDeepEqual(w.action, m1.action); });
