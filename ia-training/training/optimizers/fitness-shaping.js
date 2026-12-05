export function rankShape(fitnesses, mu) {
  const n = fitnesses.length; const m = Math.max(1, Math.min(mu | 0, n));
  const order = Array.from({ length: n }, (_, i) => i); order.sort((a, b) => (fitnesses[b] - fitnesses[a]) || (a - b));
  const rankW = new Float64Array(n); for (let i = 0; i < n; i++) rankW[i] = Math.max(0, Math.log(m + 0.5) - Math.log(i + 1));
  let i = 0; while (i < n) { let j = i + 1; while (j < n && fitnesses[order[j]] === fitnesses[order[i]]) j++;
    if (j - i > 1) { let sum = 0; for (let k = i; k < j; k++) sum += rankW[k]; const avg = sum / (j - i); for (let k = i; k < j; k++) rankW[k] = avg; } i = j; }
  let total = 0; for (let k = 0; k < n; k++) total += rankW[k]; if (total > 0) for (let k = 0; k < n; k++) rankW[k] /= total;
  const weights = new Float64Array(n); for (let r = 0; r < n; r++) weights[order[r]] = rankW[r]; return { order, weights };
}
