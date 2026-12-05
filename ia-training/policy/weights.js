// policy/weights.js — format JSON des poids, validation, défauts, sérialisation (catalogue de caractéristiques fixe).
import { FEATURE_CATALOG_VERSION, ACTION_FEATURE_NAMES, KIND_NAMES, STATE_FEATURE_NAMES } from './catalog.js';
export const WEIGHTS_VERSION = 1;
const ACTION_PRIORS = { isRemoval: 0.05, dealsDamage: 0.1, targetsOpponent: 0.1, heals: 0.05, isCreature: 0.1, isLand: 0.05, isDraw: 0.05, attackerPower: 0.1, lethalIfUnblocked: 0.2, wouldKillAttacker: 0.1, preventsLethal: 0.2, choicePay: 0.05 };
const KIND_PRIORS = { playLand: 0.1, castSpell: 0.1, activateAbility: 0.05, attackWith: 0.2, block: 0.1, passPriority: -0.05 };
const STATE_PRIORS = { lifeDiff: 0.5, creatureCountDiff: 0.3, powerDiff: 0.2, handCountDiff: 0.05, libraryDiff: 0.02, oppThreat: -0.3, untappedDiff: 0.1, flyingDiff: 0.1 };
const fill = (names, priors) => Object.fromEntries(names.map((n) => [n, priors[n] ?? 0]));
export function defaultWeights() {
  return { version: WEIGHTS_VERSION, action: fill(ACTION_FEATURE_NAMES, ACTION_PRIORS), kind: fill(KIND_NAMES, KIND_PRIORS), state: fill(STATE_FEATURE_NAMES, STATE_PRIORS),
    meta: { generation: 0, parent: null, winrate: 0, featureCatalogVersion: FEATURE_CATALOG_VERSION } };
}
export function validateWeights(w) {
  if (!w || typeof w !== 'object') throw new Error('weights: not an object');
  if (w.version !== WEIGHTS_VERSION) throw new Error('weights: bad version');
  const required = { action: ACTION_FEATURE_NAMES, kind: KIND_NAMES, state: STATE_FEATURE_NAMES };
  for (const group of ['action', 'kind', 'state']) {
    const g = w[group]; if (!g || typeof g !== 'object') throw new Error(`weights.${group}: missing`);
    for (const k in g) { const v = g[k]; if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`weights.${group}.${k}: not a finite number`); }
    for (const name of required[group]) if (!(name in g)) throw new Error(`weights.${group}.${name}: missing (catalogue v${FEATURE_CATALOG_VERSION})`);
  }
  return true;
}
export function serializeWeights(w) { validateWeights(w); return JSON.stringify(w, null, 2); }
export function parseWeights(str) { const w = JSON.parse(str); validateWeights(mergeWithDefaults(w)); return mergeWithDefaults(w); }
// Complète un vecteur partiel avec les valeurs par défaut (tous les noms du catalogue présents).
export function mergeWithDefaults(w) {
  const d = defaultWeights(); const out = { ...d, ...w, meta: { ...d.meta, ...(w.meta || {}) } };
  for (const g of ['action', 'kind', 'state']) out[g] = { ...d[g], ...(w[g] || {}) };
  return out;
}
