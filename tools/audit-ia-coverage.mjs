// Audit de couverture de l'espace d'actions de l'IA (préparation d'un entraînement).
// Usage : node tools/audit-ia-coverage.mjs [nbParties=40] [graineDepart=1] [--json]
// Trois mesures :
//  A. STATIQUE  — types d'effets référencés par la base (effet, déclencheurs, capacités activées, capacités d'hôte) sans handler dans le registre
//                 (= cartes qui « ne font rien » : l'IA entraînée apprendrait sur un monde faux).
//  B. DYNAMIQUE — commandes émises et choix demandés pendant des parties IA-vs-IA (qui répond, comment) ;
//  C. OPPORTUNITÉS — capacités activées LÉGALES offertes à un joueur à un moment donné vs capacités réellement activées.
import fs from 'node:fs';
import { GameFacade } from '../src/core/game-facade.js';
import { ChoiceService } from '../src/core/choice-service.js';
import { effects as registry } from '../src/core/effect-registry.js';
import { playGame } from '../src/sim/selfplay.js';
import CARDS from '../src/data/cards-database.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const games = Number(args[0] || 40), start = Number(args[1] || 1); const asJson = process.argv.includes('--json');

// ── A. statique ─────────────────────────────────────────────────────────────────────────────────────────────
new GameFacade().connect(); // enregistre tous les handlers
const missing = new Map(); // type -> Set(cartes)
const note = (type, card, where) => { if (!type || registry.has(type)) return; const k = `${type}`; if (!missing.has(k)) missing.set(k, new Map()); const m = missing.get(k); m.set(card.name, `${where}${card.effectStatus ? ` [${card.effectStatus}]` : ''}`); };
for (const c of CARDS) {
  note(c.effect?.type, c, 'effet');
  for (const t of c.triggers || []) note(t?.effect?.type, c, 'déclencheur');
  for (const a of c.activated || []) note(a?.effect?.type, c, 'activée');
  for (const a of c.hostAbilities || []) note(a?.effect?.type, c, 'capacité d\'hôte');
}
// Certains types sont gérés HORS du registre (effets continus d'Auras, etc.) : on les repère par une recherche dans le code source (hors base de cartes).
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.js') && !e.name.includes('cards-database') ? [`${d}/${e.name}`] : []));
const srcText = walk(new URL('../src', import.meta.url).pathname).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const handledElsewhere = (type) => srcText.includes(`'${type}'`) || srcText.includes(`"${type}"`);
const staticMissingPlayable = [...missing].map(([type, m]) => ({ type, geréHorsRegistre: handledElsewhere(type), cards: [...m].map(([n, w]) => `${n} (${w})`) }));

// ── B + C. dynamique : instrumentation des classes réelles ───────────────────────────────────────────────────
const cmd = new Map(); const choiceTypes = new Map(); const abilityOffered = new Map(); const abilityUsed = new Map(); const cast = new Map();
const bump = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const origDispatch = GameFacade.prototype.dispatch;
GameFacade.prototype.dispatch = function (type, payload = {}, source = 'player') {
  bump(cmd, `${type}${type === 'action' ? ':' + (payload?.action || '') : ''}`);
  if (type === 'castSpell' || type === 'CAST_SPELL') bump(cast, payload?.card?.name || '?');
  if (type === 'ACTIVATE_ABILITY' || type === 'activateAbility') bump(abilityUsed, payload?.permanent?.name || '?');
  const r = origDispatch.call(this, type, payload, source);
  try { // opportunités : capacités activées légales pour la partie dont c'est le tour de décider (échantillonnage par commande)
    for (const side of ['player', 'ai']) for (const p of this.state[side].battlefield) { const opts = (this.getAbilityOptions?.(p, side) || []).filter((o) => !o.manaAbility && !/mana/i.test(String(o.effect?.type || ''))); if (opts.length) bump(abilityOffered, `${p.name}`, 1); }
  } catch { /* diagnostic uniquement */ }
  return r;
};
const origRequest = ChoiceService.prototype.request;
ChoiceService.prototype.request = function (spec = {}, cont = null) { const r = origRequest.call(this, spec, cont); const k = spec.type || 'choice'; const e = choiceTypes.get(k) || { n: 0, controllers: new Set(), sizes: new Set() }; e.n++; e.controllers.add(spec.controller || 'player'); e.sizes.add((spec.options || []).length); choiceTypes.set(k, e); return r; };

const STATIC_CHOICE_TYPES = ['chooseCreatureToSacrifice','chooseKeyword','chooseMountains','chooseSource','color','counterUnlessPay','damageOrGain','erosion','farrelStrike','flotilla','handCards','libraryCard','lookTopBottom','manaColor','number','payAnyAmount','payToGainLife','payToUntap','sacrificeOrDamage','upkeepCost','wormsOfTheEarth'];
const ends = {}; let turns = 0;
for (let seed = start; seed < start + games; seed++) { const r = playGame({ seed, checkInvariants: false }); ends[r.endReason] = (ends[r.endReason] || 0) + 1; turns += r.turns; }

// ── rapport ─────────────────────────────────────────────────────────────────────────────────────────────────
const sorted = (m) => [...m].sort((a, b) => b[1] - a[1]);
const offeredNeverUsed = sorted(abilityOffered).filter(([n]) => !abilityUsed.has(n));
const report = {
  parties: games, fins: ends, toursMoyens: +(turns / games).toFixed(1),
  statique: { effetsSansHandler: staticMissingPlayable },
  commandes: Object.fromEntries(sorted(cmd)),
  choix: Object.fromEntries([...choiceTypes].map(([k, v]) => [k, { demandes: v.n, controleurs: [...v.controllers], tailles: [...v.sizes].sort((a, b) => a - b) }])),
  capacitesActivees: { commandesActivateAbility: [...abilityUsed.values()].reduce((a, b) => a + b, 0), permanentsAvecCapaciteOfferte: abilityOffered.size, offertesJamaisActivees: offeredNeverUsed.length, exemples: offeredNeverUsed.slice(0, 25).map(([n, c]) => `${n} (${c})`) },
  cartesCastees: cast.size,
  typesDeChoixJamaisRencontres: STATIC_CHOICE_TYPES.filter((t) => !choiceTypes.has(t)),
};
if (asJson) { console.log(JSON.stringify(report, null, 2)); } else {
  console.log(`\n=== Audit de couverture IA : ${games} parties (graines ${start}..${start + games - 1}) | fins ${JSON.stringify(ends)} | ${report.toursMoyens} tours moyens ===`);
  console.log(`\nA. TYPES D'EFFETS SANS HANDLER DANS LE REGISTRE : ${staticMissingPlayable.length} (dont ${staticMissingPlayable.filter((m) => m.geréHorsRegistre).length} gérés ailleurs dans le code)`); for (const m of staticMissingPlayable.slice(0, 20)) console.log(`  - ${m.type} ${m.geréHorsRegistre ? '[géré hors registre]' : '[NON GÉRÉ]'} : ${m.cards.slice(0, 6).join(', ')}${m.cards.length > 6 ? ` … (+${m.cards.length - 6})` : ''}`);
  console.log(`\nB. COMMANDES ÉMISES EN AUTO-JEU :`); for (const [k, v] of sorted(cmd)) console.log(`  ${String(v).padStart(7)}  ${k}`);
  console.log(`\n   CHOIX DEMANDÉS (type : demandes, contrôleurs) :`); for (const [k, v] of choiceTypes) console.log(`  ${k.padEnd(22)} ${String(v.n).padStart(5)}  ${[...v.controllers].join('/')}  options ${[...v.sizes].sort((a, b) => a - b).join(',')}`);
  console.log(`\nC. CAPACITÉS ACTIVÉES : ${report.capacitesActivees.commandesActivateAbility} activation(s) émise(s) par l'IA ; ${report.capacitesActivees.permanentsAvecCapaciteOfferte} carte(s) ont eu une capacité légale offerte ; ${report.capacitesActivees.offertesJamaisActivees} jamais activée(s)`);
  console.log('   ex. offertes jamais activées : ' + (report.capacitesActivees.exemples.slice(0, 15).join(', ') || '(aucune)'));
  console.log(`\n   Cartes différentes lancées : ${report.cartesCastees}`);
  console.log(`   Types de choix (${STATIC_CHOICE_TYPES.length} au total dans le code) jamais rencontrés en auto-jeu : ${report.typesDeChoixJamaisRencontres.join(', ')}`);
}
fs.mkdirSync(new URL('../docs/reports/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../docs/reports/AUDIT-IA-COUVERTURE.json', import.meta.url), JSON.stringify(report, null, 2));
