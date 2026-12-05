// src/ai/mana-plan.js — paiement AUTOMATIQUE du mana pour l'environnement IA : l'agent ne choisit pas ses terrains.
// Principe : on planifie quelles sources engager (couleurs d'abord, puis le générique en ménageant les couleurs encore utiles en main), on vérifie
// l'abordabilité avec le validateur du moteur sur une réserve TEMPORAIRE, puis on n'engage réellement qu'au moment de jouer.
import { manaCostToPool } from '../core/costs/mana-cost.js';
import { intrinsicLandMana } from '../core/continuous-effects.js';

export const COLORS = ['W', 'U', 'B', 'R', 'G'];
const ALL = [...COLORS, 'C'];

/** Sources de mana simples, dégagées et utilisables : terrains, Moxen, créatures à mana (hors mal d'invocation). Exclut les sources à usage unique ou qui ne se dégagent pas. */
export function manaSources(game, side) {
  const cached = game.__manaSrc?.get(side); if (cached) return cached; // mémoïsé pendant UNE énumération (l'état ne change pas)
  const st = game.state; const out = [];
  for (const p of st[side].battlefield) {
    if (p.tapped) continue;
    if (/Creature/.test(String(p.type || '')) && p.summoningSickness) continue;
    if (p.tapAbility?.chooseColorAmount || p.tapAbility?.doesntUntap) continue; // Black Lotus (sacrifice), Mana Vault / Basalt Monolith (ne se dégagent pas) : à l'agent de décider
    const raw = intrinsicLandMana(st, p) || String(p.produces || p.tapAbility?.produces || '');
    if (!raw) continue;
    let colors; let amount = 1;
    if (raw === 'any') colors = [...COLORS];
    else if (raw.length > 1 && [...raw].every((c) => c === raw[0])) { colors = [raw[0]]; amount = raw.length; }
    else colors = [...new Set(raw.split('').filter((c) => ALL.includes(c)))];
    if (colors.length) out.push({ perm: p, colors, amount });
  }
  game.__manaSrc?.set(side, out);
  return out;
}

/** Couleurs encore nécessaires aux AUTRES cartes de la main (pour les ménager quand on paie du générique). */
export function reserveColorsOf(game, side, exceptCard = null) {
  const need = new Set();
  for (const c of game.state[side].hand) { if (c === exceptCard || /Land/.test(String(c.type || ''))) continue; for (const k of ALL) if (manaCostToPool(c.cost || '', 0)[k] > 0) need.add(k); }
  return need;
}

/** Plan de paiement : [{ perm, color, amount }] ou null si impossible. */
export function planPayment(game, side, cost, { xValue = 0, reserve = new Set() } = {}) {
  const need = manaCostToPool(cost || '', xValue); const pool = game.state[side].mana || {};
  const left = {}; const deficit = {}; let generic = Number(need.generic || 0);
  for (const c of ALL) { const have = Number(pool[c] || 0); const use = Math.min(have, Number(need[c] || 0)); left[c] = have - use; deficit[c] = Number(need[c] || 0) - use; }
  generic = Math.max(0, generic - ALL.reduce((a, c) => a + left[c], 0));
  let sources = manaSources(game, side); const plan = [];
  const take = (src, color) => { sources = sources.filter((s) => s !== src); plan.push({ perm: src.perm, color, amount: src.amount }); return src.amount; };
  const flex = (a, b) => (a.colors.length - b.colors.length) || (a.perm.uid > b.perm.uid ? 1 : -1);
  for (const c of ALL) { while (deficit[c] > 0) { const cands = sources.filter((s) => s.colors.includes(c)).sort(flex); if (!cands.length) return null; deficit[c] -= take(cands[0], c); } }
  for (const c of ALL) if (deficit[c] < 0) generic = Math.max(0, generic + deficit[c]); // surplus d'une source multiple (ex. {C}{C}) payé en générique
  while (generic > 0) {
    const score = (s) => s.colors.filter((c) => reserve.has(c)).length;
    const cands = sources.slice().sort((a, b) => (score(a) - score(b)) || flex(a, b)); if (!cands.length) return null;
    const s = cands[0]; const color = s.colors.find((c) => !reserve.has(c)) || s.colors[0]; generic -= take(s, color);
  }
  return plan;
}

/** Exécute le plan : engage les sources (commande `tapMana`). */
export function applyPlan(game, side, plan) {
  for (const { perm, color } of plan) game.dispatch('action', { action: 'tapMana', data: { permanent: perm, controller: side, color } }, side);
}

/** Exécute `fn` avec la réserve temporairement augmentée de ce que rapporterait le plan (puis la restaure). */
export function withPlanMana(game, side, plan, fn) {
  const st = game.state[side]; const saved = { ...st.mana };
  try { for (const p of plan) st.mana[p.color] = (st.mana[p.color] || 0) + p.amount; return fn(); }
  finally { for (const k of Object.keys(st.mana)) { if (k in saved) st.mana[k] = saved[k]; else delete st.mana[k]; } }
}

/** Plan abordable pour lancer `card` (X maximal si sort à X), ou null. Retourne { plan, xValue }. */
export function affordablePlan(game, side, card) {
  const reserve = reserveColorsOf(game, side, card);
  const tryX = (x) => { const plan = planPayment(game, side, card.cost, { xValue: x, reserve }); if (!plan) return null; const ok = withPlanMana(game, side, plan, () => game.costs.canPay(side, card.cost || '', { controller: side, card, xValue: x })); return ok ? { plan, xValue: x } : null; };
  if (!card.xSpell) return tryX(0);
  let best = null; for (let x = 0; x <= 20; x++) { const r = tryX(x); if (r) best = r; else if (best) break; }
  return best;
}
