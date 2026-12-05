# Environnement IA (`src/ai/`) — interface moteur ↔ entraînement

`createEnv(defaults?)` (`src/ai/game-env.js`) adapte `GameFacade` au contrat consommé par le paquet `ia-training` (politique softmax à poids JSON, évolution champion / challenger).

```js
import { createEnv } from './src/ai/game-env.js';
const env = createEnv({ adjudicate: 'life' });
env.reset(seed, options);              // nouvelle partie (decks tirés de la graine, un par camp)
const side = env.currentSide();        // 'player' | 'ai' : qui doit décider
const obs = env.observe(side);         // observation sérialisable, SANS information cachée
const actions = env.legalActions(side);// jamais vide pour le camp qui décide, [] pour l'autre
const r = env.step(side, actions[0].id); // { done, winner: 'player'|'ai'|'draw'|null, turn }
env.simulate(side, id);                // null : prévision à un coup non prise en charge
env.stats();                           // décisions, refus du moteur (doit rester 0), fin de partie…
```

## Observation (du point de vue de `side`, qui devient « me »)
`{ turn, phase, activePlayer: 'me'|'opp', me:{ life, mana, handCount, hand[], libraryCount, graveyard[], battlefield[] }, opp:{ life, handCount, libraryCount, graveyard[], battlefield[] }, stack[], pendingChoice }`.
La **main adverse et l'ordre des bibliothèques sont absents**. Cartes : `{ id, name, types, cmc, colors, power?, toughness?, keywords }` ; permanents : + `tapped, summoningSick, damage, counters, attachedTo`. Pouvoir / endurance / mots-clés sont les valeurs EFFECTIVES (effets continus appliqués).

## Actions
`{ id, kind, card?, targets[], features }`. `kind` ∈ `playLand, castSpell, activateAbility, attackWith, confirmAttackers, block, confirmBlocks, answerChoice, passPriority`.
- **Identifiants stables** : construits avec côté + nom + rang parmi les homonymes (jamais d'`uid`, qui dépend d'un compteur global) : `land:Island`, `cast:Lightning Bolt:p:ai`, `act:Prodigal Sorcerer:0:x:ai.Hill Giant.0`, `atk:Grizzly Bears`, `blk:Hill Giant:x:ai.Grizzly Bears.0`, `choice:erosion:pay-life`, `pass`.
- **Caractéristiques** : exactement les noms du catalogue (`src/ai/catalog.js`, identique à `ia-training/policy/catalog.js`), valeurs dans [0, 1].
- Attaques et blocages sont des **micro-décisions** : une action par créature, puis `confirm…`.
- **Paiement du mana automatique** (`mana-plan.js`) : couleurs d'abord, générique en ménageant les couleurs encore utiles en main.
- Décisions triviales (seule option : passer / confirmer) jouées automatiquement.

## Options de `reset` / `createEnv`
`maxTurns` (40) · `adjudicate: 'life'` (à la limite de tours, vainqueur = plus de points de vie ; défaut `'none'` : nul) · `maxDecisionsPerTurn` (120, anti-boucle) · `maxSteps` (8000) · `decks: { player, ai }` · `deckSize` / `basicCount` · `firstPlayer` · `recordHistory` (false : historique d'actions de la façade coupé, 2 sérialisations complètes en moins par commande).

## Appariement
Les decks sont attachés aux **camps** : rejouer la même graine en échangeant les politiques fait jouer à chacune les deux decks et les deux sièges.

## Limites connues
- Fenêtres de décision : phases principales, réponses sur la pile, déclarations d'attaque / de blocage, choix en attente. Pas d'instants à l'entretien, au début de combat ni en fin de tour.
- Sources de mana spéciales non utilisées par le paiement automatique (Black Lotus, Mana Vault, Basalt Monolith, terrains à capacité activée) ; elles ne sont pas non plus proposées comme actions.
- `simulate` renvoie `null` (la politique doit fonctionner sans).
- **Un seul environnement par processus** (bus d'événements et horloge aléatoire globaux du moteur).
- Débit mesuré : 0,9 à 1,3 partie/s par cœur (l'auto-jeu intégré, à l'IA plus simple, fait ≈ 2,4). Coût dominant restant : les vérifications d'état du moteur, qui recalculent les caractéristiques de chaque permanent après chaque commande.
