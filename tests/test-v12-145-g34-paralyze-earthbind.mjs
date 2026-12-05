// V12.76 (G34) — Relevé du § 4 (lot 2) :
//  · Paralyze : la créature restait engagée POUR TOUJOURS (drapeau permanent, même après le départ de l'Aura, sans paiement) ;
//    Oracle : « ne se dégage pas ; à l'entretien de son contrôleur, il peut payer {4} : dégagez-la ».
//  · Earthbind : « si la créature enchantée a le vol, Earthbind lui inflige 2 blessures » (jamais appliqué) + elle perd le vol.
import assert from 'node:assert/strict';
import { world } from './lib/scenario.mjs';

const mana = (o) => ({ C: 0, W: 0, U: 0, B: 0, R: 0, G: 0, ...o });
// Dégagement + entretien du joueur `side` (le harnais joue le début de tour réel : dégagement puis entretien, déclencheurs inclus)
function untapAndUpkeep(w, side, m = {}) { w.phase('upkeep', { turn: side }); w.g.state[side].mana = mana(m); }
// répond « want » si l'option existe (sinon la seule option offerte : « decline » quand le paiement est impossible)
const answer = (w, want) => w.settle(() => { const o = w.g.choices.getPending()?.options || []; return o.includes(want) ? want : o[0]; });

// ── Paralyze ───────────────────────────────────────────────────────────────────────────────────────────────
{ // 1. À l'arrivée : engagée ; elle ne se dégage pas ; sans {4} elle reste engagée
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' }); // lancé par le joueur
  assert.ok(w.get('hg').tapped, 'engagée à l\'arrivée');
  untapAndUpkeep(w, 'ai', {}); answer(w, 'decline');
  assert.ok(w.get('hg').tapped, 'ne se dégage pas à l\'étape de dégagement');
}
{ // 2. À l'entretien du contrôleur de la créature : payer {4} la dégage ; refuser la laisse engagée
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' });
  untapAndUpkeep(w, 'ai', { C: 4 }); answer(w, 'pay');
  assert.equal(w.get('hg').tapped, false, '{4} payés : dégagée');
  assert.equal(Object.values(w.g.state.ai.mana).reduce((a, b) => a + b, 0), 0, '{4} dépensés');
  assert.ok(w.find('pz'), 'Paralyze reste attachée (la créature sera de nouveau retenue au prochain dégagement)');
}
{ // 3. mana insuffisant (3 seulement) : reste engagée
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' });
  untapAndUpkeep(w, 'ai', { C: 3 }); answer(w, 'pay');
  assert.ok(w.get('hg').tapped, '3 manas ne suffisent pas');
}
{ // 4. Le verrou dépend de L'AURA : une fois Paralyze partie (détruite), la créature se dégage normalement
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' }); w.step({ remove: 'pz' });
  assert.ok(w.get('hg').tapped, 'toujours engagée juste après (l\'effet « engagez » est unique)');
  untapAndUpkeep(w, 'ai', {}); answer(w, 'decline');
  assert.equal(w.get('hg').tapped, false, 'Aura partie : dégagement normal');
}
{ // 5. Le contrôleur de l'Aura n'est pas celui qui paie : l'entretien du JOUEUR (lanceur) ne déclenche rien
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' });
  untapAndUpkeep(w, 'player', { C: 4 }); answer(w, 'pay');
  assert.ok(w.get('hg').tapped, 'pas de paiement à l\'entretien du lanceur'); assert.equal(w.g.state.player.mana.C, 4, 'rien dépensé');
}

{ // 6. Le verrou ne touche QUE la créature enchantée : une autre créature engagée du même joueur se dégage normalement
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }, { name: 'Grizzly Bears', id: 'gb', tapped: true }] } });
  w.cast('Paralyze', { on: 'hg', as: 'pz' }); assert.ok(w.get('gb').tapped);
  untapAndUpkeep(w, 'ai', {}); answer(w, 'decline');
  assert.equal(w.get('gb').tapped, false, 'la voisine non enchantée se dégage'); assert.ok(w.get('hg').tapped, 'la paralysée reste engagée');
}

// ── Earthbind ──────────────────────────────────────────────────────────────────────────────────────────────
{ // 6. Créature volante : 2 blessures + perd le vol
  const w = world({ ai: { battlefield: [{ name: 'Mahamoti Djinn', id: 'md' }] } });
  w.cast('Earthbind', { on: 'md', as: 'eb' }); w.settle();
  assert.equal(w.get('md').damageMarked, 2, '2 blessures marquées'); assert.ok(!w.kws('md').includes('flying'), 'perd le vol');
}
{ // 7. Ornithopter (0/2 volant) meurt
  const w = world({ ai: { battlefield: [{ name: 'Ornithopter', id: 'o' }] } });
  w.cast('Earthbind', { on: 'o', as: 'eb' }); w.settle(); assert.ok(!w.find('o'), 'Ornithopter détruit par 2 blessures');
}
{ // 8. Créature SANS vol : aucune blessure
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Earthbind', { on: 'hg', as: 'eb' }); w.settle(); assert.ok(!(w.get('hg').damageMarked > 0), 'aucune blessure sur une non-volante');
}
{ // 9. Protection contre le rouge : Earthbind (rouge) ne peut même pas la cibler (G33)
  const w = world({ ai: { battlefield: [{ name: 'Mahamoti Djinn', id: 'md' }] } });
  w.cast('Red Ward', { on: 'md', as: 'rw', side: 'ai' }); w.cast('Earthbind', { on: 'md', illegal: /illégale/ });
}
console.log('OK V12.76 G34 : Paralyze (verrou lié à l\'Aura, {4} à l\'entretien du contrôleur) ; Earthbind (2 blessures si volante + perd le vol).');
