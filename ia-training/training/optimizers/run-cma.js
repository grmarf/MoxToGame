import { hash32 } from '../../policy/rng.js';
import { serializeWeights } from '../../policy/weights.js';
import { flatten, unflatten } from './vectorize.js';
import { createSepCma } from './sepcma.js';
export async function runCma({ champion, evaluate, confirm, groups = {}, lambda = 16, sigma = 0.5, seed = 1, maxGames = 10000, confirmEvery = 5, seedsPerGeneration = 10, onGeneration = null, archiveSize = 5, bounds = null } = {}) {
  if (!champion) throw new Error('runCma: champion required'); if (typeof evaluate !== 'function') throw new Error('runCma: evaluate required'); if (typeof confirm !== 'function') throw new Error('runCma: confirm required');
  const { vector: mean0, keys } = flatten(champion, groups); const n = mean0.length; if (n === 0) throw new Error('runCma: no active features (all groups frozen)');
  const cma = createSepCma({ mean: mean0, sigma, lambda, seed, bounds });
  let currentChampion = champion; const archive = []; let gamesUsed = 0; let generation = 0; let lastConfirmedStr = null; let lastPromotedStr = null;
  function seedsForGeneration(gen) { const gBase = hash32((seed + gen * 0x9E3779B1) | 0); const seeds = new Array(seedsPerGeneration); for (let i = 0; i < seedsPerGeneration; i++) seeds[i] = hash32((gBase + i * 0x9E3779B1) | 0) >>> 0; return seeds; }
  while (gamesUsed < maxGames) {
    const seeds = seedsForGeneration(generation); const sols = cma.ask(); const candidates = sols.map((v) => unflatten(currentChampion, keys, v));
    const { fitness, games } = await evaluate(candidates, seeds); gamesUsed += (games | 0); cma.tell(sols, fitness); generation++;
    let promoted = false;
    if (generation % confirmEvery === 0 && gamesUsed < maxGames) {
      const meanCand = unflatten(currentChampion, keys, cma.mean()); const meanStr = serializeWeights(meanCand);
      if (meanStr !== lastConfirmedStr && meanStr !== lastPromotedStr) { const verdict = await confirm(meanCand); gamesUsed += (verdict.total | 0); lastConfirmedStr = meanStr;
        if (verdict.promote) { archive.push(currentChampion); while (archive.length > archiveSize) archive.shift(); currentChampion = meanCand; lastPromotedStr = meanStr; promoted = true; } }
    }
    if (onGeneration) { let bestFit = -Infinity, sumFit = 0; for (let i = 0; i < fitness.length; i++) { if (fitness[i] > bestFit) bestFit = fitness[i]; sumFit += fitness[i]; } onGeneration({ generation, gamesUsed, sigma: cma.sigma(), bestFitness: bestFit, meanFitness: sumFit / fitness.length, promoted }); }
  }
  return { champion: currentChampion, archive, gamesUsed, generation, sigma: cma.sigma() };
}
