// training/evolve.js — mutation / croisement / challengers.
import { gaussian } from '../policy/rng.js';
// Pas de mutation d'un poids = sigma × max(floor, |poids|) : le bruit suit l'échelle des GRANDS poids ; plancher 1,0 = pas absolu pour les poids proches de zéro (un plancher plus bas, 0,2, divisait l'exploration par cinq et bloquait l'apprentissage sur le banc d'essai).
// `freeze` : groupes non mutés (par défaut aucun). Les poids `state` n'ont aucune pression de sélection quand la simulation est coupée : on les gèle.
export function mutate(weights, sigma, rng, { freeze = [], floor = 1.0 } = {}) {
  const copy = structuredClone(weights);
  for (const group of ['action', 'kind', 'state']) {
    if (!copy[group] || freeze.includes(group)) continue;
    for (const k in copy[group]) copy[group][k] += sigma * Math.max(floor, Math.abs(copy[group][k])) * gaussian(rng);
  }
  return copy;
}
export function crossover(a, b, rng) {
  const copy = structuredClone(a);
  for (const group of ['action', 'kind', 'state']) for (const k in copy[group]) { if (rng() < 0.5 && b[group] && k in b[group]) copy[group][k] = b[group][k]; }
  return copy;
}
export function makeChallengers({ champion, lambda, sigma, rng, mateWeights = null, crossoverRate = 0.0, freeze = [], floor = 1.0 }) {
  const challengers = [];
  for (let i = 0; i < lambda; i++) {
    let base = champion; if (mateWeights && rng() < crossoverRate) base = crossover(champion, mateWeights, rng);
    const ch = mutate(base, sigma, rng, { freeze, floor });
    ch.meta = { ...(champion.meta || {}), generation: (champion.meta?.generation ?? 0) + 1, parent: champion.meta?.generation ?? 0 };
    challengers.push(ch);
  }
  return challengers;
}
