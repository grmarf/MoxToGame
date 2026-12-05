import { stateFeatures } from "./features.js";
export function createPolicy(weights, opts = {}) {
  const { temperature = 0.1, rng, simulate = true } = opts;
  if (temperature > 0 && typeof rng !== "function") throw new Error("createPolicy: rng required when temperature > 0");
  const aW = weights.action || {}; const kW = weights.kind || {}; const sW = weights.state || {};
  function scoreAction(action) {
    let s = 0; const k = action.kind;
    if (k && kW[k] !== undefined) s += kW[k];
    const f = action.features;
    if (f) { for (const key in f) { const w = aW[key]; if (w) s += w * f[key]; } }
    return s;
  }
  function simulateScore(action, env) {
    if (!simulate || !env || typeof env.simulate !== "function") return 0;
    let side; try { side = env.currentSide ? env.currentSide() : null; } catch { side = null; }
    if (!side) return 0;
    let next; try { next = env.simulate(side, action.id); } catch { next = null; }
    if (!next) return 0;
    const sf = stateFeatures(next); let add = 0;
    for (const key in sf) { const w = sW[key]; if (w) add += w * sf[key]; }
    return add;
  }
  function choose(observation, actions, env) {
    const n = actions.length; if (n === 0) throw new Error("choose: empty actions");
    const scores = new Float64Array(n);
    for (let i = 0; i < n; i++) scores[i] = scoreAction(actions[i]) + simulateScore(actions[i], env);
    if (temperature <= 0) {
      let best = 0;
      for (let i = 1; i < n; i++) if (scores[i] > scores[best] || (scores[i] === scores[best] && actions[i].id < actions[best].id)) best = i;
      return actions[best].id;
    }
    let maxS = -Infinity; for (let i = 0; i < n; i++) if (scores[i] > maxS) maxS = scores[i];
    const probs = new Float64Array(n); let sum = 0;
    for (let i = 0; i < n; i++) { const p = Math.exp((scores[i] - maxS) / temperature); probs[i] = p; sum += p; }
    let r = rng() * sum;
    for (let i = 0; i < n; i++) { r -= probs[i]; if (r <= 0) return actions[i].id; }
    return actions[n - 1].id;
  }
  return { choose };
}
