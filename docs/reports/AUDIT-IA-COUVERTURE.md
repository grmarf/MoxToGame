# Audit de couverture de l'espace d'actions de l'IA (préparation de l'IA entraînée)

Outil : `node tools/audit-ia-coverage.mjs [nbParties] [graineDepart]` (résultats bruts dans `AUDIT-IA-COUVERTURE.json`). Mesure faite sur **60 parties IA-vs-IA** (graines 1 à 60, 60 victoires, 14 tours en moyenne, 212 cartes différentes lancées).

## Constats

| # | Constat | Gravité | État |
|---|---|---|---|
| 1 | **Un choix dont le contrôleur est l'IA figeait la partie en jeu réel.** `ChoiceService` met le choix « en attente » ; l'interface ne traite que `player` ; `choices.resolve` n'était appelé que par l'interface et par l'auto-jeu ; aucun `chooser` n'était installé. Reproduit : Mana Vault engagée de l'IA, Worms of the Earth, etc. → aucune progression. | **Bloquant** (jeu réel) | **Corrigé (G40)** : `createAiChooser`, installé par `installAIController` |
| 2 | **L'IA n'émet jamais `activateAbility`** : 0 activation sur 60 parties, alors que 39 cartes ont eu une capacité légale non-mana à portée (Maze of Ith, Prodigal Sorcerer, Scarwood Hag, Living Wall, Pendelhaven, Oasis…). Toute capacité activée est invisible pour l'agent. | Élevée (entraînement) | Ouvert |
| 3 | **Jeu de commandes de l'IA** : `nextPhase`, `passPriority`, `tapMana`, `playLand`, `castSpell`, `declareAttackers`, `declareBlockers` uniquement. Pas d'activation, pas de choix de mode, pas de réponse réfléchie aux choix (préférences fixes par type). | Élevée | Ouvert |
| 4 | **21 types de choix dans le code, 8 rencontrés en 60 parties.** Jamais rencontrés : `chooseCreatureToSacrifice`, `chooseKeyword`, `chooseMountains`, `color`, `counterUnlessPay`, `damageOrGain`, `erosion`, `farrelStrike`, `manaColor`, `payAnyAmount`, `payToGainLife`, `sacrificeOrDamage`, `upkeepCost`, `wormsOfTheEarth`. Une IA entraînée sur parties aléatoires ne les verra presque jamais. | Moyenne | Ouvert (scénarios forcés / curriculum) |
| 5 | **Décisions prises par le moteur à la place du joueur** : carte exilée par Necropolis (plus haute valeur de mana), deux terrains sacrifiés pour Worms of the Earth (engagés d'abord). L'agent ne peut pas les piloter. | Moyenne | Ouvert |
| 6 | **Le moteur ne tient qu'UN choix en attente** (`ChoiceService.pending` est un emplacement unique) : une nouvelle demande écrase silencieusement la précédente. Non reproduit en partie, mais risque réel pour un agent qui enchaîne des choix. | À vérifier | Ouvert |
| 7 | **Effets sans handler** : 4 types dans la base. `grantKeyword` est géré hors du registre (effets continus : faux positif, vérifié en partie réelle). Réellement non gérés : `colorChangeWord` (Sleight of Mind), `untapX` (Candelabra of Tawnos), `mill` (Millstone) — trois cartes **sans statut** (non revendiquées comme implémentées). | Faible | Informatif |

## Ce que l'audit n'a PAS mesuré
- La qualité de jeu de l'IA actuelle (heuristiques de `pickAiTarget`, blocage, attaque).
- L'existence d'une interface d'**observation** sérialisable et d'une **énumération des actions légales** (`legalActions(game, side)`) : à concevoir avant l'entraînement (`serialization.js` existe, non audité).
- Le comportement de l'IA contre un humain via l'interface (le correctif G40 est vérifié en pilotage headless fidèle, pas par un clic).

## Recommandations avant l'entraînement
1. **Unifier l'espace d'actions** : une fonction qui énumère toutes les actions légales (jouer un terrain, lancer un sort avec cibles et modes, activer une capacité avec son indice réel, tap de mana avec couleur, passer, attaquer, bloquer, réponses aux choix) et un point d'entrée unique pour les appliquer.
2. **Rendre les choix pilotables** : transformer les décisions « moteur » (#5) en vrais choix à options ; garantir que chaque type de choix expose `options`, `min`, `max`.
3. **Ajouter `activateAbility` à l'IA** (même naïvement) pour que les capacités activées apparaissent dans les données d'entraînement.
4. **Couvrir les choix rares** par des scénarios forcés (decks et états de départ ciblés) plutôt que par le seul auto-jeu aléatoire.
5. **Levée du risque #6** : file d'attente de choix (ou erreur explicite) au lieu de l'écrasement silencieux.
6. Garder `tools/audit-ia-coverage.mjs` comme **indicateur de progression** (commandes, types de choix vus, capacités offertes jamais activées).
