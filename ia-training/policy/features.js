function sumMana(m) { if (!m) return 0; let s = 0; for (const k in m) s += m[k] || 0; return s; }
function creatures(bf) { if (!Array.isArray(bf)) return []; return bf.filter((p) => Array.isArray(p.types) && p.types.includes("Creature")); }
function sumPower(list) { let s = 0; for (const c of list) s += c.power || 0; return s; }
function tanh(x) { return Math.tanh(x); }
export function stateFeatures(obs) {
  const me = (obs && obs.me) || {}; const opp = (obs && obs.opp) || {};
  const meLife = me.life ?? 20; const oppLife = opp.life ?? 20;
  const meCr = creatures(me.battlefield); const oppCr = creatures(opp.battlefield);
  const mePow = sumPower(meCr); const oppPow = sumPower(oppCr);
  const meHand = me.handCount ?? 0; const oppHand = opp.handCount ?? 0;
  const meLib = me.libraryCount ?? 0; const oppLib = opp.libraryCount ?? 0;
  const meUntapped = meCr.filter((c) => !c.tapped).length; const oppUntapped = oppCr.filter((c) => !c.tapped).length;
  const meFly = meCr.filter((c) => Array.isArray(c.keywords) && c.keywords.includes("flying")).length;
  const oppFly = oppCr.filter((c) => Array.isArray(c.keywords) && c.keywords.includes("flying")).length;
  const threat = oppPow / Math.max(1, meLife);
  return {
    lifeDiff: tanh((meLife - oppLife) / 15), creatureCountDiff: tanh((meCr.length - oppCr.length) / 4),
    powerDiff: tanh((mePow - oppPow) / 8), handCountDiff: tanh((meHand - oppHand) / 5),
    libraryDiff: tanh((meLib - oppLib) / 20), manaAvailable: tanh(sumMana(me.mana) / 6),
    oppThreat: -tanh(threat), untappedDiff: tanh((meUntapped - oppUntapped) / 4), flyingDiff: tanh((meFly - oppFly) / 3),
  };
}
