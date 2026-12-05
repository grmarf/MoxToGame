// src/ai/observation.js — observation sérialisable du point de vue d'un camp. INFORMATION CACHÉE : pas de main adverse, pas d'ordre des bibliothèques.
import { effectivePowerToughness, effectiveKeywords } from '../core/continuous-effects.js';

const ME = 'me', OPP = 'opp';
const typesOf = (c) => String(c?.type || '').split(/\s+/).filter(Boolean);
export const sideLabel = (viewer, side) => (side === viewer ? ME : OPP);

export function cardSummary(c) {
  return { id: c.uid, name: c.name, types: typesOf(c), cmc: Number(c.cmc || 0), colors: [...(c.color || [])], ...(c.power !== undefined && c.power !== null ? { power: Number(c.power), toughness: Number(c.toughness) } : {}), keywords: (c.keywords || []).map((k) => String(k).toLowerCase()) };
}
export function permSummary(game, p) {
  let pt = { power: p.power, toughness: p.toughness }; try { pt = effectivePowerToughness(game.state, p); } catch { /* base */ }
  let kw = p.keywords || []; try { kw = effectiveKeywords(game.state, p); } catch { /* base */ }
  const counters = {}; for (const c of p.counters || []) counters[c.type] = (counters[c.type] || 0) + 1;
  const base = cardSummary(p);
  return { ...base, ...(pt.power !== undefined && pt.power !== null ? { power: Number(pt.power), toughness: Number(pt.toughness) } : {}), keywords: kw.map((k) => String(k).toLowerCase()), tapped: !!p.tapped, summoningSick: !!p.summoningSickness, damage: Number(p.damageMarked || 0), counters, attachedTo: p.attachedTo ?? null };
}
const jsonSafe = (v) => (v && typeof v === 'object' ? (v.name ?? v.uid ?? v.id ?? JSON.stringify(v)) : v);

export function buildObservation(game, viewer, { pendingFor = null } = {}) {
  const st = game.state; const other = viewer === 'player' ? 'ai' : 'player'; const me = st[viewer]; const op = st[other];
  const stack = (game.stack.items || []).map((it) => ({ id: it.id, controller: sideLabel(viewer, it.controller), kind: it.type === 'spell' ? 'spell' : 'ability', name: it.source?.name || it.name || '?',
    targets: it.targetInfo ? [{ kind: it.targetInfo.kind || 'permanent', id: String(it.targetInfo.uid ?? it.targetInfo.id ?? it.targetInfo.side ?? '') }] : [] }));
  const pc = pendingFor && pendingFor.controller === viewer ? { type: pendingFor.type, options: (pendingFor.options || []).map(jsonSafe), min: Number(pendingFor.min ?? 1), max: Number(pendingFor.max ?? 1), prompt: pendingFor.prompt || '' } : null;
  return {
    turn: game.turnManager.turnNumber, phase: game.turnManager.phase, activePlayer: sideLabel(viewer, game.turnManager.activePlayer),
    me: { life: me.life, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, ...(me.mana || {}) }, handCount: me.hand.length, hand: me.hand.map(cardSummary), libraryCount: me.library.length, graveyard: me.graveyard.map(cardSummary), battlefield: me.battlefield.map((p) => permSummary(game, p)) },
    opp: { life: op.life, handCount: op.hand.length, libraryCount: op.library.length, graveyard: op.graveyard.map(cardSummary), battlefield: op.battlefield.map((p) => permSummary(game, p)) },
    stack, pendingChoice: pc,
  };
}
