import { calculateCharacteristics } from '../continuous-effects.js';
import { canPayMana, payMana } from '../costs/mana-cost.js';
/**
 * V12.76 (lot G4) — effets de la famille « blessures » : Haunting Wind, Inquisition.
 */
function damagePlayer(ctx, side, n, effect) {
  if (!ctx.api.state?.[side] || !(n > 0)) return 0;
  const opts = { color: ctx.sourceCard?.color?.[0] || null, source: ctx.sourceCard, meta: { effect } };
  if (ctx.api.applyDamageToPlayer) ctx.api.applyDamageToPlayer(side, n, opts); else ctx.api.state[side].life -= n;
  return n;
}

export function registerC92Effects(registry) {
  const reg = (type, fn) => (registry.has(type) ? registry.register(type, fn, { replace: true }) : registry.register(type, fn));

  // Bottle of Suleiman (face perdante) : « vous inflige 5 blessures » = blessures au CONTRÔLEUR de la source, par le chemin canonique
  // (prévention / remplacement respectés). `damage` avec target:'self' ne faisait rien : ce handler ne lit qu'une cible explicite.
  reg('damageController', (ctx, effect) => {
    const n = Number(effect.amount ?? 0);
    damagePlayer(ctx, ctx.controllerKey, n, 'damageController');
    ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} blessures à ${ctx.controllerKey === 'player' ? 'vous' : "l'adversaire"}.`, ctx.controllerKey);
  });

  // V12.76 (lot G15) : Curse Artifact — « cette Aura inflige 2 blessures à ce joueur, sauf s'il sacrifie cet artefact ». « Ce joueur » = le
  // contrôleur de l'artefact ENCHANTÉ (il peut différer du contrôleur de l'Aura) ; c'est LUI qui choisit : sacrifier l'artefact ou subir.
  reg('damageUnlessSacrificeEnchanted', (ctx, effect) => {
    const aura = ctx.sourceCard; const host = aura?.attachedTo ? ctx.api.findPermanent(aura.attachedTo) : null; if (!host) return null;
    const side = host.controller; const n = Number(effect.amount ?? 1);
    const apply = (picked) => {
      const c = Array.isArray(picked) ? picked[0] : picked;
      if (c === 'sacrifice') { ctx.api.zones.moveToGraveyard(host, { toSide: host.owner, reason: 'sacrifice' }); ctx.api.log?.(`${host.name} est sacrifié (${aura.name}).`, side); }
      else { damagePlayer(ctx, side, n, 'damageUnlessSacrificeEnchanted'); ctx.api.log?.(`${aura.name} : ${n} blessures à ${side === 'player' ? 'vous' : "l'adversaire"}.`, side); }
      return c;
    };
    const chosen = ctx.api.choose({ type: 'sacrificeOrDamage', controller: side, options: ['sacrifice', 'damage'], min: 1, max: 1, prompt: `Sacrifiez ${host.name} ou subissez ${n} blessures.`, defaultValue: 'damage' }, apply);
    return chosen != null ? apply(chosen) : null;
  });

  // V12.76 (G24) : Relic Bind — « choisissez l'un : 1 blessure au joueur ciblé ; ou le joueur ciblé gagne 1 PV ». Le contrôleur de l'AURA choisit le mode ET le
  // joueur : les 4 combinaisons sont proposées en un seul vrai choix (défaut : 1 blessure à l'adversaire).
  reg('chooseDamageOrGain', (ctx, effect) => {
    const n = Number(effect.amount ?? 1); const me = ctx.controllerKey; const opp = me === 'player' ? 'ai' : 'player';
    const apply = (picked) => {
      const c = Array.isArray(picked) ? picked[0] : picked; const [mode, who] = String(c || 'damage-opponent').split('-'); const side = who === 'self' ? me : opp;
      if (mode === 'gain') { ctx.api.state[side].life += n; ctx.api.log?.(`${ctx.sourceCard?.name} : ${side === 'player' ? 'vous gagnez' : "l'adversaire gagne"} ${n} PV.`, me); }
      else { damagePlayer(ctx, side, n, 'chooseDamageOrGain'); ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} blessure(s) à ${side === 'player' ? 'vous' : "l'adversaire"}.`, me); }
      return c;
    };
    const chosen = ctx.api.choose({ type: 'damageOrGain', controller: me, options: ['damage-opponent', 'damage-self', 'gain-self', 'gain-opponent'], min: 1, max: 1,
      prompt: `${ctx.sourceCard?.name} : ${n} blessure à l'adversaire, ${n} blessure à vous, ${n} PV pour vous ou ${n} PV pour l'adversaire ?`, defaultValue: 'damage-opponent' }, apply);
    return chosen != null ? apply(chosen) : null;
  });

  // V12.76 (G27) : Goblin Shrine — « elle inflige 1 blessure à chaque créature Gobelin » (toutes les créatures du sous-type, des deux camps ; la source est l'Aura qui vient de partir).
  reg('damageEachMatching', (ctx, effect) => {
    const n = Number(effect.amount ?? 1); const color = ctx.sourceCard?.color?.[0] || null; const sub = String(effect.subtype || '').toLowerCase();
    for (const p of ctx.api.allPermanents().filter((x) => /\bCreature\b/i.test(String(x.type || '')) && String(x.subtype || '').toLowerCase().split(/\s+/).includes(sub))) {
      if (ctx.api.applyDamageToPermanent) ctx.api.applyDamageToPermanent(p, n, { color, source: ctx.sourceCard, meta: { effect: 'damageEachMatching' } });
      else p.damageMarked = (p.damageMarked || 0) + n;
    }
    ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} blessure à chaque créature ${effect.subtype}.`, ctx.controllerKey);
    ctx.api.checkStateBasedDeaths();
  });

  // V12.76 (G28) : Venom / Infinite Authority — « détruisez l'autre créature à la fin du combat » : effet DIFFÉRÉ (`state.delayedEffects`, exécuté par le
  // TurnManager à l'étape de fin de combat). `thenCounter` : « au début de la prochaine étape finale, si elle a été détruite ainsi, +1/+1 sur la 1re créature ».
  reg('destroyOtherAtEndOfCombat', (ctx, effect) => {
    const aura = ctx.sourceCard; const ev = ctx.triggerEvent || {}; const hostUid = aura?.attachedTo; if (!hostUid) return;
    const other = ev.attacker?.uid === hostUid ? ev.blocker : (ev.blocker?.uid === hostUid ? ev.attacker : null); if (!other?.uid) return;
    const st = ctx.api.state; st.delayedEffects = st.delayedEffects || [];
    st.delayedEffects.push({ at: 'endOfCombat', kind: 'destroy', targetUid: other.uid, thenCounterOn: effect.thenCounter ? hostUid : null, sourceName: aura.name });
  });

  // V12.76 (G28) : Farrel's Mantle — « si la créature enchantée attaque et n'est pas bloquée, son contrôleur peut lui faire infliger (force + 2) à une AUTRE
  // créature ciblée ; dans ce cas elle n'assigne aucune blessure de combat ce tour ». La cible est choisie à la résolution (approximation : pas au moment du déclenchement).
  reg('farrelStrike', (ctx, effect) => {
    const aura = ctx.sourceCard; const host = ctx.api.findPermanent(aura?.attachedTo); if (!host) return null; const hostSide = ctx.api.findPermSide(host);
    const others = ctx.api.allPermanents().filter((p) => p.uid !== host.uid && /\bCreature\b/i.test(String(p.type || '')));
    const apply = (picked) => {
      const c = Array.isArray(picked) ? picked[0] : picked; if (!c || c === 'decline') return { choice: 'decline' };
      const target = ctx.api.findPermanent(c); if (!target) return { choice: 'decline' };
      const power = calculateCharacteristics(ctx.api.state, host).power + Number(effect.bonus ?? 2);
      ctx.api.applyDamageToPermanent(target, power, { color: host.color?.[0] || null, source: host, meta: { effect: 'farrelStrike' } });
      host.noCombatDamageTurn = ctx.api.state.turnNumber; // « n'assigne aucune blessure de combat ce tour »
      ctx.api.log?.(`${aura.name} : ${host.name} inflige ${power} blessures à ${target.name}.`, hostSide); ctx.api.checkStateBasedDeaths();
      return { choice: c };
    };
    const chosen = ctx.api.choose({ type: 'farrelStrike', controller: hostSide, options: ['decline', ...others.map((p) => p.uid)], min: 1, max: 1,
      prompt: `${aura.name} : ${host.name} inflige sa force + ${effect.bonus ?? 2} à une autre créature (puis n'assigne aucune blessure de combat) ?`, defaultValue: 'decline' }, apply);
    return chosen != null ? apply(chosen) : null;
  });

  // V12.76 (G28) : Backfire — « chaque fois que la créature enchantée vous inflige des blessures, Backfire en inflige autant au contrôleur de cette créature ».
  reg('reflectDamage', (ctx) => {
    const ev = ctx.triggerEvent || {}; const n = Number(ev.amount || 0); if (!(n > 0)) return;
    const src = ev.source ? ctx.api.findPermanent(ev.source.uid) : null; const side = src ? ctx.api.findPermSide(src) : null; if (!side) return;
    damagePlayer(ctx, side, n, 'reflectDamage'); ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} blessure(s) renvoyée(s) à ${side === 'player' ? 'vous' : "l'adversaire"}.`, side);
  });

  // V12.76 (G28) : Power Leak — « à l'entretien du contrôleur de l'enchantement enchanté, ce joueur peut payer n'importe quel montant de mana ; l'Aura lui inflige 2 blessures ;
  // prévenez-en X, X = mana payé ». Choix 0..min(2, mana disponible) : au-delà de 2, payer ne préviendrait rien de plus.
  reg('payAnyAmountOrDamage', (ctx, effect) => {
    const aura = ctx.sourceCard; const host = ctx.api.findPermanent(aura?.attachedTo); const hostSide = host ? ctx.api.findPermSide(host) : null; if (!hostSide) return null;
    const dmg = Number(effect.damage ?? 2); const p = ctx.api.state[hostSide]; const total = Object.values(p.mana || {}).reduce((a, b) => a + (Number(b) || 0), 0); const max = Math.min(dmg, total);
    const apply = (picked) => {
      const x = Math.max(0, Math.min(max, Number(Array.isArray(picked) ? picked[0] : picked) || 0));
      if (x > 0 && canPayMana(p, `{${x}}`)) payMana(p, `{${x}}`);
      damagePlayer(ctx, hostSide, dmg - x, 'payAnyAmountOrDamage'); ctx.api.log?.(`${aura.name} : ${x} mana payé, ${dmg - x} blessure(s).`, hostSide); return x;
    };
    const chosen = ctx.api.choose({ type: 'payAnyAmount', controller: hostSide, options: Array.from({ length: max + 1 }, (_, i) => String(i)), min: 1, max: 1,
      prompt: `${aura.name} : combien de mana payer pour prévenir ses ${dmg} blessures ?`, defaultValue: '0' }, apply);
    return chosen != null ? apply(chosen) : null;
  });

  // V12.76 (G32) : Tangle Kelp — « à l'arrivée de cette Aura, engagez la créature enchantée ».
  // V12.76 (G34) : Earthbind — « si la créature enchantée a le vol, [l'Aura] lui inflige N blessures ». Le vol est lu SANS tenir compte de cette
  // Aura (qui le retire justement) : on la détache le temps du calcul.
  reg('damageEnchantedIfFlying', (ctx, effect) => {
    const aura = ctx.sourceCard; const h = ctx.api.findPermanent(aura?.attachedTo); if (!h) return;
    const uid = aura.attachedTo; aura.attachedTo = null; let flying = false;
    try { flying = calculateCharacteristics(ctx.api.state, h).keywords.includes('flying'); } finally { aura.attachedTo = uid; }
    if (!flying) return;
    ctx.api.applyDamageToPermanent(h, Number(effect.amount || 2), { color: aura.color?.[0] || null, source: aura, meta: { effect: 'damageEnchantedIfFlying' } });
    ctx.api.log?.(`${aura.name} inflige ${effect.amount || 2} blessures à ${h.name}.`, ctx.controllerKey); ctx.api.checkStateBasedDeaths?.();
  });
  // V12.76 (G36) : Abu Ja'far — « détruisez toutes les créatures qui le bloquent ou qu'il bloque ; elles ne peuvent pas être régénérées ».
  // La source est déjà morte : on lit les liens attaquant/bloqueurs dans l'état du combat en cours (rien hors combat).
  // V12.76 (G36) : Tetravus — « à votre entretien, retirez n marqueurs +1/+1 → n jetons Tetravite 1/1 volants (ne peuvent pas être enchantés) ».
  // Les jetons gardent l'identité de leur Tetravus (`createdByUid`) : l'autre capacité n'exile que ceux créés AVEC LUI.
  const askNumber = (ctx, max, prompt, apply) => {
    const options = Array.from({ length: max + 1 }, (_, i) => i);
    const done = (chosen, resumeCtx = ctx) => { if (!Number.isInteger(chosen) || chosen < 0 || chosen > max) return null; apply(resumeCtx, chosen); return chosen; };
    const chosen = ctx.api.choose({ type: 'number', controller: ctx.controllerKey, options, min: 1, max: 1, prompt, defaultValue: 0 }, done);
    return chosen != null ? done(chosen) : null;
  };
  reg('tetravusSplit', (ctx) => {
    const me = ctx.api.findPermanent(ctx.sourceCard?.uid); if (!me) return null; const plus = (me.counters || []).filter((c) => c.type === '+1/+1').length; if (!plus) return null;
    return askNumber(ctx, plus, `${me.name} : combien de marqueurs +1/+1 retirer (chaque marqueur devient un jeton Tetravite 1/1 volant) ?`, (rc, n) => {
      if (!n) return; const live = rc.api.findPermanent(me.uid); if (!live) return; let left = n; live.counters = (live.counters || []).filter((c) => (c.type === '+1/+1' && left > 0) ? (left--, false) : true);
      const side = rc.api.findPermSide(live) || rc.controllerKey;
      const created = registry.resolve('createToken', { ...rc, controllerKey: side }, { type: 'createToken', amount: n, name: 'Tetravite', subtype: 'Tetravite', tokenType: 'Artifact Creature', color: [], power: 1, toughness: 1, keywords: ['flying'], controller: side });
      for (const t of created || []) { t.createdByUid = live.uid; t.cantBeEnchanted = true; }
      rc.api.log?.(`${live.name} : ${n} marqueur(s) retiré(s), ${n} jeton(s) Tetravite.`, side);
    });
  });
  reg('tetravusMerge', (ctx) => {
    const me = ctx.api.findPermanent(ctx.sourceCard?.uid); if (!me) return null; const side = ctx.api.findPermSide(me) || ctx.controllerKey;
    const mine = () => ctx.api.state[side].battlefield.filter((p) => p.createdByUid === me.uid); if (!mine().length) return null;
    return askNumber(ctx, mine().length, `${me.name} : combien de jetons Tetravite exiler (chacun donne un marqueur +1/+1) ?`, (rc, n) => {
      if (!n) return; const live = rc.api.findPermanent(me.uid); if (!live) return; const toExile = mine().slice(0, n);
      for (const t of toExile) { if (rc.api.zones?.exile) rc.api.zones.exile(t); else { const bf = rc.api.state[side].battlefield; bf.splice(bf.indexOf(t), 1); } }
      live.counters = Array.isArray(live.counters) ? live.counters : []; for (let i = 0; i < toExile.length; i++) live.counters.push({ type: '+1/+1' });
      rc.api.log?.(`${live.name} : ${toExile.length} jeton(s) exilé(s), ${toExile.length} marqueur(s) +1/+1.`, side);
    });
  });
  // V12.76 (G38) : Necropolis — « exilez une carte créature de votre cimetière : mettez X marqueurs +0/+1 sur lui, X = valeur de mana de la carte exilée ».
  // La carte est celle désignée (targetInfo graveyardCard) ou, à défaut, la créature de plus haute valeur de mana (limite : pas de fenêtre de choix).
  reg('necropolisGrow', (ctx) => {
    const side = ctx.controllerKey; const gy = ctx.api.state[side].graveyard; const me = ctx.api.findPermanent(ctx.sourceCard?.uid); if (!me) return;
    const creatures = gy.filter((c) => /Creature/i.test(String(c.type || ''))); if (!creatures.length) return;
    const card = (ctx.targetInfo?.kind === 'graveyardCard' && creatures.includes(ctx.targetInfo.card)) ? ctx.targetInfo.card : [...creatures].sort((a, b) => Number(b.cmc || 0) - Number(a.cmc || 0))[0];
    const x = Math.max(0, Number(card.cmc || 0));
    if (ctx.api.zones?.exile) ctx.api.zones.exile(card); else { ctx.api.state[side].graveyard = gy.filter((c) => c !== card); (ctx.api.state[side].exile = ctx.api.state[side].exile || []).push(card); }
    me.counters = Array.isArray(me.counters) ? me.counters : []; for (let i = 0; i < x; i++) me.counters.push({ type: '+0/+1' });
    ctx.api.log?.(`${me.name} : ${card.name} exilée, ${x} marqueur(s) +0/+1.`, side);
  });
  // V12.76 (G38) : Goblin Flotilla — début de chaque combat : son contrôleur peut payer {R} ; sinon, ce combat, la créature qui le bloque / qu'il bloque gagne l'initiative.
  reg('flotillaCombat', (ctx) => {
    const me = ctx.api.findPermanent(ctx.sourceCard?.uid); if (!me) return null; const side = ctx.api.findPermSide(me) || ctx.controllerKey;
    const mark = (paid) => { me.flotillaUnpaidTurn = paid ? null : ctx.api.state.turnNumber; };
    const apply = (chosen, rc = ctx) => { const p = rc.api.state[side]; if (chosen === 'pay' && canPayMana(p, '{R}')) { payMana(p, '{R}'); mark(true); rc.api.log?.(`${me.name} : {R} payé.`, side); return 'pay'; } mark(false); return 'decline'; };
    const options = [...(canPayMana(ctx.api.state[side], '{R}') ? ['pay'] : []), 'decline'];
    const chosen = ctx.api.choose({ type: 'flotilla', controller: side, options, prompt: `${me.name} : payez {R} pour que ses adversaires de combat ne gagnent pas l'initiative ?`, defaultValue: 'decline' }, apply);
    return chosen != null ? apply(Array.isArray(chosen) ? chosen[0] : chosen) : null;
  });
  reg('flotillaGift', (ctx) => {
    const me = ctx.api.findPermanent(ctx.sourceCard?.uid); const ev = ctx.triggerEvent || {}; if (!me || me.flotillaUnpaidTurn !== ctx.api.state.turnNumber) return;
    const other = ev.attacker?.uid === me.uid ? ev.blocker : (ev.blocker?.uid === me.uid ? ev.attacker : null); const live = other?.uid ? ctx.api.findPermanent(other.uid) : null; if (!live) return;
    live.tempKeywords = live.tempKeywords || []; if (!live.tempKeywords.includes('first strike')) live.tempKeywords.push('first strike');
    ctx.api.log?.(`${me.name} : ${live.name} gagne l'initiative jusqu'à la fin du tour.`, ctx.controllerKey);
  });
  // V12.76 (G38) : Merseine — retire un marqueur net (capacité offerte à la créature enchantée, payée par son contrôleur).
  reg('merseineRemoveNet', (ctx, effect) => {
    const aura = ctx.api.findPermanent(effect.auraUid); if (!aura) return; const i = (aura.counters || []).findIndex((c) => c.type === 'net'); if (i < 0) return;
    aura.counters.splice(i, 1); ctx.api.log?.(`${aura.name} : un marqueur net retiré (${(aura.counters || []).filter((c) => c.type === 'net').length} restant).`, ctx.controllerKey);
  });
  reg('merseine', () => {}); // l'Aura elle-même : ciblage de la créature ; le verrou de dégagement est lu depuis l'Aura (turn-manager)
  reg('destroyCombatants', (ctx, effect) => {
    const c = ctx.api.combatState?.(); const me = ctx.sourceCard?.uid; if (!c || !me) return;
    const uidOf = (x) => x?.uid ?? x?.objectId ?? x; const victims = new Set();
    for (const a of c.attackers || []) {
      const blockers = (c.blockers?.[uidOf(a)] || []).map(uidOf);
      if (uidOf(a) === me) blockers.forEach((b) => victims.add(b));
      else if (blockers.includes(me)) victims.add(uidOf(a));
    }
    for (const uid of victims) { const p = ctx.api.findPermanent(uid); if (p && uid !== me) { ctx.api.log?.(`${ctx.sourceCard.name} : ${p.name} est détruite.`, ctx.controllerKey); ctx.api.destroyPermanent(p, { noRegen: !!effect.noRegen }); } }
    ctx.api.checkStateBasedDeaths?.();
  });
  reg('tapEnchanted', (ctx) => { const h = ctx.api.findPermanent(ctx.sourceCard?.attachedTo); if (h) { h.tapped = true; ctx.api.log?.(`${ctx.sourceCard.name} : ${h.name} est engagée.`, ctx.controllerKey); } });

  // V12.76 (G29) : Reset — « dégagez tous les terrains que vous contrôlez ».
  reg('untapAllLands', (ctx) => { let n = 0; for (const p of ctx.api.state[ctx.controllerKey].battlefield) if (/\bLand\b/i.test(String(p.type || '')) && p.tapped) { p.tapped = false; n++; } ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} terrain(s) dégagé(s).`, ctx.controllerKey); });

  // Rapid Fire — « la créature ciblée gagne l'initiative jusqu'à la fin du tour ; si elle n'a pas la sauvagerie, elle gagne la sauvagerie 2 ».
  reg('rapidFire', (ctx) => {
    const t = ctx.api.findPermanent(ctx.targetInfo?.uid || ctx.targetInfo?.perm || ctx.targetInfo); if (!t) return;
    const have = calculateCharacteristics(ctx.api.state, t).keywords.some((k) => /^rampage\d+$/.test(k));
    t.tempKeywords = [...new Set([...(t.tempKeywords || []), 'first strike', ...(have ? [] : ['rampage2'])])];
    ctx.api.log?.(`${t.name} gagne l'initiative${have ? '' : ' et la sauvagerie 2'} jusqu'à la fin du tour.`, ctx.controllerKey);
  });

  // Berserk — « piétinement et +X/+0 jusqu'à la fin du tour, X = sa force ; à la prochaine étape finale, détruisez-la si elle a attaqué ce tour-ci ».
  reg('berserk', (ctx) => {
    const t = ctx.api.findPermanent(ctx.targetInfo?.uid || ctx.targetInfo?.perm || ctx.targetInfo); if (!t) return;
    const x = calculateCharacteristics(ctx.api.state, t).power; t.tempBuffs = [...(t.tempBuffs || []), { power: x, toughness: 0 }];
    t.tempKeywords = [...new Set([...(t.tempKeywords || []), 'trample'])];
    const st = ctx.api.state; st.delayedEffects = st.delayedEffects || []; st.delayedEffects.push({ at: 'nextEndStep', kind: 'destroyIfAttacked', targetUid: t.uid, turnNumber: st.turnNumber, sourceName: ctx.sourceCard?.name });
    ctx.api.log?.(`${t.name} gagne le piétinement et +${x}/+0 jusqu'à la fin du tour.`, ctx.controllerKey);
  });

  // V12.76 (G30) : Nettling Imp — « la créature ciblée attaque ce tour si possible ; détruisez-la au début de la prochaine étape de fin si elle n'a pas attaqué ».
  // Effet DIFFÉRÉ indépendant du Diablotin (ruling 2004 : s'il part, la créature est quand même détruite ; une créature qui ne PEUT pas attaquer est détruite aussi).
  reg('nettlingImp', (ctx) => {
    const t = ctx.api.findPermanent(ctx.targetInfo?.uid || ctx.targetInfo?.perm || ctx.targetInfo); if (!t) return;
    const st = ctx.api.state; t.mustAttack = true; t.mustAttackTurn = st.turnNumber;
    st.delayedEffects = st.delayedEffects || []; st.delayedEffects.push({ at: 'nextEndStep', kind: 'destroyIfNotAttacked', targetUid: t.uid, turnNumber: st.turnNumber, sourceName: ctx.sourceCard?.name });
    ctx.api.log?.(`${ctx.sourceCard?.name} : ${t.name} doit attaquer ce tour, sinon il sera détruit.`, ctx.controllerKey);
  });

  // Siren's Call — « les créatures du joueur actif attaquent ce tour si possible ; à la prochaine étape finale, détruisez les créatures non-Mur qu'il contrôle qui n'ont pas
  // attaqué ; ignorez celles qu'il ne contrôlait pas depuis le début du tour ». Instantané pris à la résolution.
  reg('sirenCall', (ctx) => {
    const st = ctx.api.state; const opp = ctx.controllerKey === 'player' ? 'ai' : 'player'; const uids = [];
    for (const p of st[opp].battlefield) {
      if (!/\bCreature\b/i.test(String(p.type || ''))) continue;
      p.mustAttack = true; p.mustAttackTurn = st.turnNumber;
      const continuous = p.enteredTurn == null || p.enteredTurn < st.turnNumber; const wall = String(p.subtype || '').toLowerCase().split(/\s+/).includes('wall');
      if (continuous && !wall) uids.push(p.uid);
    }
    st.delayedEffects = st.delayedEffects || []; st.delayedEffects.push({ at: 'nextEndStep', kind: 'destroyNonWallsNotAttacked', side: opp, uids, turnNumber: st.turnNumber, sourceName: ctx.sourceCard?.name });
    ctx.api.log?.(`${ctx.sourceCard?.name} : les créatures adverses doivent attaquer ce tour.`, ctx.controllerKey);
  });

  // Haunting Wind : « chaque fois qu'un artefact devient la source d'une capacité activée, inflige 3 blessures à son contrôleur ».
  // Le joueur touché est celui qui a ACTIVÉ la capacité (événement `artifactAbilityActivated`), pas le contrôleur de Haunting Wind.
  reg('damageEventPlayer', (ctx, effect) => {
    const side = ctx.triggerEvent?.controller || ctx.triggerEvent?.side;
    if (!side) return;
    const n = effect.amountFrom === 'eventToughness' ? Math.max(0, Number(ctx.triggerEvent?.toughness ?? 0)) : Number(effect.amount ?? 1); // V12.76 (G20) : Creature Bond (blessures = endurance de la créature morte)
    damagePlayer(ctx, side, n, 'damageEventPlayer');
    ctx.api.log?.(`${ctx.sourceCard?.name} : ${n} blessures à ${side === 'player' ? 'vous' : "l'adversaire"}.`, ctx.controllerKey);
  });

  // Inquisition : la main du joueur ciblé est révélée ; blessures = nombre de cartes de la couleur indiquée qu'elle contient.
  reg('damagePerColorInHand', (ctx, effect) => {
    const t = ctx.targetInfo;
    const side = t?.kind === 'player' ? t.side : null;
    if (!side || !ctx.api.state?.[side]) return;
    const color = String(effect.color || 'W').toUpperCase();
    const hand = ctx.api.state[side].hand || [];
    ctx.api.log?.(`${ctx.sourceCard?.name} : main révélée de ${side === 'player' ? 'vous' : "l'adversaire"} — ${hand.map((c) => c.name).join(', ') || '(vide)'}.`, ctx.controllerKey);
    const n = hand.filter((c) => [].concat(c.color || []).map((x) => String(x).toUpperCase()).includes(color)).length;
    damagePlayer(ctx, side, n, 'damagePerColorInHand');
  });
}
