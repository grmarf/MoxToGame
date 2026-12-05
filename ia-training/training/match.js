import { hash32 } from '../policy/rng.js';
export function playMatch(env, policyA, policyB, seed, options = {}) {
  const maxSteps = options.maxSteps ?? 5000; const resetOptions = options.resetOptions ?? {};
  env.reset(seed, resetOptions);
  let res = null; let steps = 0;
  while (steps++ < maxSteps) {
    const side = env.currentSide(); const policy = side === "player" ? policyA : policyB;
    const obs = env.observe(side); const actions = env.legalActions(side);
    if (!actions || actions.length === 0) break;
    const actionId = policy.choose(obs, actions, env);
    res = env.step(side, actionId);
    if (res && res.done) break;
  }
  let winner = null;
  if (res) { if (res.winner === "player") winner = "A"; else if (res.winner === "ai") winner = "B"; else if (res.winner === "draw") winner = "draw"; }
  return { winner, turns: res?.turn ?? steps };
}
export function playPairedMatches(env, makePolicyA, makePolicyB, seeds, options = {}) {
  let aWins = 0, bWins = 0, draws = 0, turns = 0;
  for (const seed of seeds) {
    const a1 = makePolicyA(hash32(seed * 4 + 1)); const b1 = makePolicyB(hash32(seed * 4 + 2));
    const r1 = playMatch(env, a1, b1, seed, options);
    if (r1.winner === "A") aWins++; else if (r1.winner === "B") bWins++; else draws++; turns += r1.turns;
    const a2 = makePolicyA(hash32(seed * 4 + 3)); const b2 = makePolicyB(hash32(seed * 4 + 4));
    const r2 = playMatch(env, b2, a2, seed, options);
    if (r2.winner === "B") aWins++; else if (r2.winner === "A") bWins++; else draws++; turns += r2.turns;
  }
  return { aWins, bWins, draws, turns, total: seeds.length * 2 };
}
