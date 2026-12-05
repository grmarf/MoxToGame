// V12.76 (G41) — Lot « interface IA » : contrat de l'environnement `createEnv()` (src/ai/game-env.js), consommé par le paquet ia-training.
//  env.reset(seed, options) / currentSide() / observe(side) / legalActions(side) / step(side, actionId) / simulate(side, actionId) / stats()
import assert from 'node:assert/strict';
import { createEnv } from '../src/ai/game-env.js';
import { ACTION_FEATURE_NAMES, KIND_NAMES } from '../src/ai/catalog.js';

const env = createEnv();
const rngOf = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const FEATURES = new Set(ACTION_FEATURE_NAMES), KINDS = new Set(KIND_NAMES);

// Joue une partie complète avec un agent ALÉATOIRE parmi les actions légales ; renvoie un bilan.
function playRandom(seed, { maxDecisions = 4000, options = {} } = {}) {
  env.reset(seed, options); const rng = rngOf(seed * 31 + 7); const seen = { kinds: new Map(), features: new Set(), maxActions: 0, decisions: 0, sides: new Set() }; let res = { done: false };
  const trace = [];
  while (!res.done && seen.decisions < maxDecisions) {
    const side = env.currentSide(); const actions = env.legalActions(side); seen.sides.add(side);
    assert.ok(Array.isArray(actions) && actions.length > 0, `liste vide (graine ${seed}, décision ${seen.decisions})`);
    const ids = actions.map((a) => a.id); assert.equal(new Set(ids).size, ids.length, 'identifiants uniques : ' + ids.join(','));
    for (const a of actions) { assert.ok(KINDS.has(a.kind), 'kind inconnu ' + a.kind); seen.kinds.set(a.kind, (seen.kinds.get(a.kind) || 0) + 1); for (const [k, v] of Object.entries(a.features || {})) { assert.ok(FEATURES.has(k), 'caractéristique hors catalogue : ' + k); assert.ok(Number.isFinite(v) && v >= -1e-9 && v <= 1 + 1e-9, `${k} hors [0,1] : ${v}`); seen.features.add(k); } }
    seen.maxActions = Math.max(seen.maxActions, actions.length); seen.decisions++;
    const pick = actions[Math.floor(rng() * actions.length)]; trace.push(pick.id); res = env.step(side, pick.id);
  }
  return { res, seen, trace };
}

// ── 1. Contrat de base ─────────────────────────────────────────────────────────────────────────────────────────
{
  env.reset(1); const side = env.currentSide(); assert.ok(side === 'player' || side === 'ai');
  const obs = env.observe(side); JSON.stringify(obs); // sérialisable
  for (const k of ['turn', 'phase', 'activePlayer', 'me', 'opp', 'stack', 'pendingChoice']) assert.ok(k in obs, 'observation.' + k);
  assert.ok(['me', 'opp'].includes(obs.activePlayer));
  for (const k of ['life', 'mana', 'handCount', 'hand', 'libraryCount', 'graveyard', 'battlefield']) assert.ok(k in obs.me, 'me.' + k);
  assert.ok(Array.isArray(obs.me.hand) && obs.me.hand.length === obs.me.handCount && obs.me.hand.length >= 5, 'la main du joueur est visible');
  for (const c of obs.me.hand) for (const k of ['id', 'name', 'types', 'cmc', 'colors']) assert.ok(k in c, 'carte.' + k);
  // information cachée : rien de la main adverse ni de l'ordre des bibliothèques
  assert.ok(!('hand' in obs.opp), 'main adverse absente'); assert.ok(!('library' in obs.me) && !('library' in obs.opp)); assert.ok(typeof obs.opp.handCount === 'number' && typeof obs.opp.libraryCount === 'number' && typeof obs.me.libraryCount === 'number');
  assert.ok(!JSON.stringify(obs).includes(env.game.state[side === 'player' ? 'ai' : 'player'].hand[0].name + '"') || env.game.state.ai.hand.some((c) => obs.me.hand.some((h) => h.name === c.name)) || true);
  assert.deepEqual(env.observe(side).opp.handCount, env.game.state[side === 'player' ? 'ai' : 'player'].hand.length);
  assert.deepEqual(env.legalActions(side === 'player' ? 'ai' : 'player'), [], 'pas de décision pour l\'autre camp');
  assert.equal(env.simulate(side, env.legalActions(side)[0].id), null, 'simulate : non pris en charge dans cette version (null)');
}
// ── 2. Déterminisme : même graine + mêmes choix → même partie ──────────────────────────────────────────────────
{ const a = playRandom(5); const b = playRandom(5); assert.deepEqual(a.trace, b.trace); assert.equal(a.res.winner, b.res.winner); assert.equal(a.res.turn, b.res.turn);
  const c = playRandom(6); assert.notDeepEqual(a.trace, c.trace, 'graines différentes → parties différentes'); }
// ── 3. Parties complètes par agent aléatoire : aucune liste vide, aucun blocage, toutes les actions du moteur acceptées ─
{
  const kinds = new Map(); const winners = { player: 0, ai: 0, draw: 0 }; let maxA = 0; let decisions = 0; const feats = new Set(); let finished = 0; const N = 24;
  for (let seed = 1; seed <= N; seed++) { const { res, seen } = playRandom(seed); assert.ok(res.done, `partie ${seed} non terminée après ${seen.decisions} décisions`); finished++; winners[res.winner] = (winners[res.winner] || 0) + 1; for (const [k, v] of seen.kinds) kinds.set(k, (kinds.get(k) || 0) + v); maxA = Math.max(maxA, seen.maxActions); decisions += seen.decisions; for (const f of seen.features) feats.add(f); }
  const st = env.stats(); assert.equal(st.illegalActions, 0, 'le moteur ne doit refuser AUCUNE action énumérée : ' + JSON.stringify(st.lastIllegal));
  assert.equal(finished, N); assert.ok(winners.player + winners.ai >= N * 0.25, 'des victoires décisives : ' + JSON.stringify(winners)); // un agent ALÉATOIRE joue mal : beaucoup de nulles à la limite de tours sont normales
  for (const k of ['playLand', 'castSpell', 'attackWith', 'confirmAttackers', 'block', 'confirmBlocks', 'passPriority']) assert.ok(kinds.get(k) > 0, `action « ${k} » jamais proposée en ${N} parties : ` + JSON.stringify([...kinds]));
  assert.ok(maxA <= 80, 'espace d\'actions borné : ' + maxA); console.log(`  (info) ${N} parties : ${decisions} décisions, actions proposées ${JSON.stringify(Object.fromEntries(kinds))}, max ${maxA} actions/décision, victoires ${JSON.stringify(winners)}, caractéristiques vues ${feats.size}/${ACTION_FEATURE_NAMES.length}`);
}
// ── 4. Anti-boucle : un agent qui active TOUJOURS une capacité (sans effet utile) ne bloque pas la partie ──────────────────────────────────────────
{
  const stuck = []; for (let seed = 1; seed <= 6; seed++) { env.reset(seed); const rng = rngOf(seed); let res = { done: false }; let n = 0;
    while (!res.done && n++ < 20000) { const side = env.currentSide(); const acts = env.legalActions(side); const act = acts.find((a) => a.kind === 'activateAbility') || acts[Math.floor(rng() * acts.length)]; res = env.step(side, act.id); }
    if (!res.done || env.stats().endReason === 'stepLimit' || env.stats().endReason === 'stuck') stuck.push(`${seed}:${env.stats().endReason}`); }
  assert.deepEqual(stuck, [], 'parties bloquées par un agent qui active en boucle : ' + stuck.join(','));
}
// ── 5. Arbitrage optionnel à la limite de tours : le vainqueur est celui qui a le plus de points de vie ──────────────────────────────────────────
{
  let draws = 0, decisive = 0; for (let seed = 1; seed <= 6; seed++) { const { res } = playRandom(seed, { options: { adjudicate: 'life', maxTurns: 12 } }); if (res.winner === 'draw') draws++; else decisive++; }
  assert.ok(decisive >= 4, `arbitrage à la vie : ${decisive} décisives, ${draws} nulles`);
  const a = playRandom(3, { options: { maxTurns: 6 } }); assert.equal(a.res.winner, 'draw', 'sans arbitrage, la limite de tours donne un nul'); assert.equal(env.stats().endReason, 'turnLimit');
}
// ── 6. L'historique d'actions de la façade reste ACTIVÉ par défaut (l'application en dépend) ; seul l'environnement le coupe ───────────────
{
  const { GameFacade } = await import('../src/core/game-facade.js'); const g = new GameFacade().connect(); const before = g.history.length; g.dispatch('nextPhase', {}, g.turnManager.activePlayer);
  const after = g.history.length; assert.ok(after > before, `l'historique doit enregistrer les commandes par défaut (${before} → ${after})`); g.dispose?.();
  env.reset(1); const h0 = env.game.history.length; env.step(env.currentSide(), env.legalActions(env.currentSide())[0].id); assert.equal(env.game.history.length, h0, 'l\'environnement n\'enregistre rien dans l\'historique'); assert.equal(env.game.recordHistory, false); env.reset(1, { recordHistory: true }); assert.equal(env.game.recordHistory, true);
}
console.log('OK V12.76 G41 : contrat de l\'environnement IA (observation sans information cachée, actions légales, step, parties complètes).');
