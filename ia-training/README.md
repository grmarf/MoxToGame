# ia-training — entraînement d'une IA par champion / challenger (MoxToGame)

Code initial écrit par DeepSeek, **relu, exécuté et corrigé** ici. 47 tests (`node --test test/*.test.js`, Node 22, aucune dépendance).

## Lancer
```bash
node --test test/*.test.js
node training/run.js --env ./mon-env.js --champion champion.json --workers 8 --generations 20 \
     [--lambda 6] [--screen 80] [--games 300] [--min-games 150] [--seed 1] [--sigma 0.5] [--simulate]
```
`mon-env.js` exporte `createEnv()` respectant le contrat d'interface (observation, `legalActions`, `step`, `simulate`, `currentSide`).

## Principe
1. **Criblage** : λ challengers (champion muté) jouent `--screen` parties contre le champion (camps échangés, mêmes graines).
2. **Confirmation** : le meilleur rejoue sur des **graines fraîches** avec test séquentiel de Wilson ; promu seulement si la borne inférieure à 95 % dépasse 50 %.
3. **Anti-dérive** : le promu doit faire ≥ 45 % contre un ancien champion tiré au sort (archive de 5).
4. Le champion est un JSON de poids (`champion.json`), chargé par le jeu avec `createPolicy`.

## Corrections apportées au code livré (vérifiées par test)
- Catalogue **fixe** de caractéristiques (`policy/catalog.js`) : `validateWeights` refuse un vecteur incomplet.
- Poids d'état **gelés** quand la simulation est coupée (ils n'ont alors aucune pression de sélection et dérivaient au hasard).
- Confirmation sur graines fraîches (le meilleur de λ était promu sur l'échantillon qui l'avait désigné : biais du gagnant).
- Arrêt séquentiel réellement utilisé (`evaluateChallengerAsync`) ; configuration impossible refusée (`gamesPerEval < minGamesForPromotion`).
- Graines dérivées par hachage (`hash32`) au lieu de XOR de constantes voisines.
- Import du module d'environnement par URL `file://` et détection du point d'entrée via `pathToFileURL` (Windows).
- CLI à options ; journal enrichi (pas, criblage, confirmation, Wilson, archive).

## Ce qui n'est PAS démontré
Sur le mini-jeu factice, le code corrigé et l'original sont **comparables** (champion mauvais amélioré sur 2 graines sur 4 contre 3 sur 4 ; échantillon trop petit). Le calendrier du pas (règle du 1/5 sur le criblage, plancher 1,0, pas minimal 0,35) est à **régler sur le vrai moteur**, pas sur le jouet.
Autres limites : politique linéaire ; les poids d'état ne s'apprennent qu'avec `--simulate` ; un Worker est lancé par tâche (le module d'environnement est réimporté à chaque fois) ; le jeu factice ne couvre ni blocages ni choix.


---

## v2 — optimiseur sep-CMA-ES (écrit par DeepSeek, revu et testé ici)
Fichiers : `training/optimizers/{vectorize,fitness-shaping,sepcma,run-cma}.js`, `bench/synthetic.js` (livré tel quel), `bench/synthetic-fixed.js` (corrigé), `bench/cma-vs-engine-mock.mjs`.
`runCma({ champion, evaluate, confirm, groups, lambda, sigma, seed, maxGames, confirmEvery, ... })` : l'optimiseur ignore le moteur ; on lui fournit `evaluate(candidats, graines)` (même graines pour tous) et `confirm(candidat)` (test de promotion sur graines fraîches).

### Résultats mesurés
- **Tests** : 47 sur 47 (19 nouveaux : déterminisme, reprise exacte, paires antithétiques, invariance du classement, gel des groupes, budget).
- **Banc synthétique livré : inutilisable.** Départ à x = 0 où la vraie probabilité de gagner vaut ~0 : fitness plate, résultat 0,000 pour tous les optimiseurs et tous les problèmes. Il ne mesure rien.
- **Banc corrigé** (`synthetic-fixed.js` : départ à 50 %, instance neuve par exécution — le banc livré partageait l'état de dérive de sep-CMA entre les graines), 20 000 parties, 10 graines, n = 53, λ = 16 :

| problème | sep-CMA : parties pour p ≥ 0,9 (médiane) | (1+λ)-ES : idem | meilleur p médian (sep-CMA / (1+λ)) |
|---|---|---|---|
| sphère | 2 880 | 7 990 | 0,966 / 0,883 |
| aiguille (3 dimensions utiles sur 53) | 1 600 | **1 020** | 0,957 / 0,950 |
| sphère avec dérive | 3 040 | 8 840 | 0,965 / 0,891 |

  Sur des paysages **lisses** (cuvette quadratique), sep-CMA atteint la cible environ 2,8× plus vite ; sur « l'aiguille », le (1+λ) est plus rapide. Ces bancs sont favorables à CMA-ES par construction (régularité, un seul optimum, pas de non-transitivité).
- **Dans le vrai pipeline `runCma`** sur le jeu factice (champion de départ volontairement mauvais, 7 000 parties, 4 graines) : amélioré sur **1 graine sur 4**, pas final 0,5 → 0,06. Pour mémoire, sur la même situation : (1+λ) original 3 sur 4, (1+λ) corrigé 2 sur 4. **Aucune différence démontrable** (échantillon trop petit).

### Limites à connaître
- La règle « le pas ne s'effondre jamais » n'est tenue qu'au sens trivial : le plancher relatif vaut 1e-4 × σ₀ (5·10⁻⁵ pour σ₀ = 0,5), donc le pas peut baisser fortement (0,06 observé) sans jamais être bloqué. À reprendre avec un plancher réellement utile (ex. 0,2 × σ₀) **après mesure sur le vrai moteur**.
- `confirm` ne teste que la **moyenne** de la distribution ; `restore()` rejoue `rngCalls` appels (coût linéaire).
- Le jeu factice et les bancs synthétiques ne disent rien de la difficulté du vrai jeu (non-transitivité, bruit réel, 480 cartes). **Aucun réglage ne doit être figé avant des mesures sur le vrai moteur.**
