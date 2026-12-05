export function wilsonLower(wins, n, z = 1.96) {
  if (n === 0) return 0; const p = wins / n; const denom = 1 + (z * z) / n; const center = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n); return Math.max(0, Math.min(1, (center - margin) / denom));
}
export function wilsonUpper(wins, n, z = 1.96) {
  if (n === 0) return 1; const p = wins / n; const denom = 1 + (z * z) / n; const center = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n); return Math.max(0, Math.min(1, (center + margin) / denom));
}
export function shouldPromote({ aWins, bWins, draws, minGames = 150, z = 1.96 }) {
  const total = aWins + bWins + draws;
  if (total < minGames) return { promote: false, reason: "insufficient-games", lower: 0, total };
  const wins = aWins + draws * 0.5; const lower = wilsonLower(wins, total, z);
  return { promote: lower > 0.5, lower, wins, total };
}
export function evaluateChallenger({ playBatch, targetGames = 300, minGames = 150, batchSize = 40, z = 1.96 }) {
  let aWins = 0, bWins = 0, draws = 0;
  while (aWins + bWins + draws < targetGames) {
    const remain = targetGames - (aWins + bWins + draws); const n = Math.min(batchSize, remain);
    const b = playBatch(n); aWins += b.aWins; bWins += b.bWins; draws += b.draws;
    const total = aWins + bWins + draws; if (total < minGames) continue;
    const wins = aWins + draws * 0.5; const lo = wilsonLower(wins, total, z); const hi = wilsonUpper(wins, total, z);
    if (lo > 0.5) return { aWins, bWins, draws, promote: true, earlyStop: false, lower: lo };
    if (hi < 0.5) return { aWins, bWins, draws, promote: false, earlyStop: true, lower: lo };
  }
  const total = aWins + bWins + draws; const wins = aWins + draws * 0.5; const lo = wilsonLower(wins, total, z);
  return { aWins, bWins, draws, promote: lo > 0.5, earlyStop: false, lower: lo };
}

// Version ASYNCHRONE (playBatch peut dépendre de workers) : même contrat que evaluateChallenger.
export async function evaluateChallengerAsync({ playBatch, targetGames = 300, minGames = 150, batchSize = 40, z = 1.96 }) {
  let aWins = 0, bWins = 0, draws = 0;
  while (aWins + bWins + draws < targetGames) {
    const n = Math.min(batchSize, targetGames - (aWins + bWins + draws));
    const b = await playBatch(n); aWins += b.aWins; bWins += b.bWins; draws += b.draws;
    const total = aWins + bWins + draws; if (total < minGames) continue;
    const wins = aWins + draws * 0.5; const lo = wilsonLower(wins, total, z); const hi = wilsonUpper(wins, total, z);
    if (lo > 0.5) return { aWins, bWins, draws, promote: true, earlyStop: false, lower: lo, total };
    if (hi < 0.5) return { aWins, bWins, draws, promote: false, earlyStop: true, lower: lo, total };
  }
  const total = aWins + bWins + draws; const wins = aWins + draws * 0.5; const lo = wilsonLower(wins, total, z);
  return { aWins, bWins, draws, promote: lo > 0.5, earlyStop: false, lower: lo, total };
}
