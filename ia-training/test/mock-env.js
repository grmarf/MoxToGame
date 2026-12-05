import { mulberry32 } from "../policy/rng.js";
export function createEnv() {
  let state = null; let rng = null;
  function reset(seed) { rng = mulberry32(seed >>> 0); state = { seed, turn: 1, current: "player", player: { life: 10 }, ai: { life: 10 }, over: false, winner: null }; }
  function observe(side) { const me = state[side]; const opp = state[side === "player" ? "ai" : "player"];
    return { turn: state.turn, phase: "main1", activePlayer: "me", me: { life: me.life, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, handCount: 0, hand: [], libraryCount: 0, graveyard: [], battlefield: [] }, opp: { life: opp.life, handCount: 0, libraryCount: 0, graveyard: [], battlefield: [] }, stack: [], pendingChoice: null }; }
  function legalActions() { return [ { id: "attack", kind: "castSpell", features: { dealsDamage: 2, isRemoval: 1, targetsOpponent: 1 } }, { id: "heal", kind: "activateAbility", features: { heals: 1 } }, { id: "pass", kind: "passPriority", features: {} } ]; }
  function step(side, actionId) {
    if (state.over) return { done: true, winner: state.winner, turn: state.turn };
    const me = state[side]; const oppSide = side === "player" ? "ai" : "player"; const opp = state[oppSide];
    if (actionId === "attack") { opp.life -= 2; if (opp.life <= 0) { state.over = true; state.winner = side; } }
    else if (actionId === "heal") { me.life = Math.min(10, me.life + 1); } else if (actionId === "pass") { } else { throw new Error("unknown action " + actionId); }
    if (!state.over) { if (side === "ai") { state.turn++; state.current = "player"; } else { state.current = "ai"; } }
    return { done: state.over, winner: state.winner, turn: state.turn };
  }
  function currentSide() { return state.current; }
  function simulate(side, actionId) { const saved = structuredClone(state); try { step(side, actionId); return observe(side); } finally { state = saved; } }
  return { reset, observe, legalActions, step, currentSide, simulate };
}
export default createEnv;
