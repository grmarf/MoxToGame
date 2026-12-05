# Manuel — lancer les tests d’optimisation de l’IA

Ce document explique comment lancer, depuis son PC, les tests et mesures disponibles dans **MoxToGame** pour vérifier et optimiser l’IA.

> Le dépôt contient actuellement des tests de comportement IA, un auto-jeu IA contre IA, un benchmark de performance et un audit de couverture. Il ne contient pas encore de script complet d’entraînement d’un modèle de politique.

## 1. Prérequis

Installer les outils suivants :

- **Git** : https://git-scm.com/downloads
- **Node.js LTS**, de préférence Node 20 ou plus récent : https://nodejs.org/
- **npm**, installé avec Node.js

Vérifier l’installation :

```bash
node --version
npm --version
git --version
```

Le projet utilise des modules JavaScript natifs (`type: module`) et ne nécessite aucune dépendance npm obligatoire pour les tests actuels.

## 2. Récupérer le projet

Cloner le dépôt :

```bash
git clone https://github.com/grmarf/MoxToGame.git
cd MoxToGame
```

Pour récupérer la dernière version si le projet est déjà cloné :

```bash
git pull origin main
```

Vérifier que l’on se trouve bien à la racine du projet :

```bash
# Bash / macOS / Linux
pwd
ls package.json src tests tools
```

Sous PowerShell :

```powershell
Get-Location
Get-ChildItem package.json, src, tests, tools
```

## 3. Lancer tous les tests du projet

La commande standard est :

```bash
npm test
```

Elle exécute tous les fichiers `tests/*.mjs` dans l’ordre alphabétique et s’arrête dès qu’un test échoue.

Un test réussi affiche généralement des lignes commençant par `OK`. La commande doit se terminer avec le code de sortie `0`.

Pour vérifier explicitement le code de sortie sous Bash :

```bash
npm test
printf 'Code de sortie : %s\n' "$?"
```

Sous PowerShell :

```powershell
npm test
$LASTEXITCODE
```

## 4. Tests IA ciblés

Pour tester uniquement les fonctionnalités directement liées à l’IA, utiliser les commandes suivantes depuis la racine.

### Bash, macOS et Linux

```bash
node tests/test-ai-loop.mjs
node tests/test-ai-targeting.mjs
node tests/test-v12-20-ai-plan-validity.mjs
node tests/test-v12-91-ia-decisions-legales.mjs
node tests/test-v12-92-banc-selfplay.mjs
node tests/test-v12-126-ia-attaquants-obligatoires.mjs
node tests/test-v12-151-g40-ia-choix-sans-gel.mjs
node tests/test-v12-152-ia-env-contrat.mjs
node tests/test-v12-153-ia-env-actions.mjs
```

Les derniers tests vérifient notamment :

- que les décisions de l’IA sont légales et ne bloquent pas la partie ;
- que les choix d’attaque et de blocage sont cohérents ;
- que l’auto-jeu IA contre IA termine correctement ;
- que l’environnement `createEnv()` respecte le contrat prévu pour une politique d’IA ;
- que les actions exposées à une politique sont stables et exécutables.

### PowerShell Windows

```powershell
node tests/test-ai-loop.mjs
node tests/test-ai-targeting.mjs
node tests/test-v12-20-ai-plan-validity.mjs
node tests/test-v12-91-ia-decisions-legales.mjs
node tests/test-v12-92-banc-selfplay.mjs
node tests/test-v12-126-ia-attaquants-obligatoires.mjs
node tests/test-v12-151-g40-ia-choix-sans-gel.mjs
node tests/test-v12-152-ia-env-contrat.mjs
node tests/test-v12-153-ia-env-actions.mjs
```

## 5. Benchmark d’auto-jeu IA contre IA

Le benchmark intégré lance 50 parties avec une graine de départ égale à `1` :

```bash
npm run bench
```

Cette commande correspond à :

```bash
node tools/bench-selfplay.mjs 50 1
```

La syntaxe générale est :

```bash
node tools/bench-selfplay.mjs <nombre_de_parties> <graine_de_depart>
```

Exemples :

```bash
# 10 parties, graines 1 à 10
node tools/bench-selfplay.mjs 10 1

# 100 parties, graines 500 à 599
node tools/bench-selfplay.mjs 100 500
```

### Mesures à surveiller

Comparer entre deux versions :

- le nombre de parties terminées normalement ;
- le nombre de parties bloquées ou abandonnées ;
- la durée totale ;
- le nombre moyen de tours ;
- le débit en parties par seconde ;
- les éventuelles violations d’invariants ou erreurs d’action.

Pour comparer proprement deux versions, utiliser le même nombre de parties et la même graine de départ.

Exemple de mesure enregistrée dans un fichier :

```bash
node tools/bench-selfplay.mjs 100 1 | tee bench-100-seed-1.txt
```

Sous PowerShell :

```powershell
node tools/bench-selfplay.mjs 100 1 | Tee-Object bench-100-seed-1.txt
```

## 6. Audit de couverture de l’IA

L’audit vérifie trois aspects :

1. **Couverture statique** : effets présents dans la base de cartes mais sans handler connu ;
2. **Couverture dynamique** : commandes et choix réellement rencontrés pendant l’auto-jeu ;
3. **Capacités activées** : capacités proposées légalement et capacités effectivement utilisées.

Lancer l’audit par défaut, sur 40 parties à partir de la graine 1 :

```bash
node tools/audit-ia-coverage.mjs
```

La syntaxe est :

```bash
node tools/audit-ia-coverage.mjs <nombre_de_parties> <graine_de_depart>
```

Exemples :

```bash
# Audit rapide
node tools/audit-ia-coverage.mjs 10 1

# Audit plus large
node tools/audit-ia-coverage.mjs 200 1
```

L’audit produit aussi automatiquement le rapport JSON suivant :

```text
docs/reports/AUDIT-IA-COUVERTURE.json
```

Pour obtenir directement un rapport JSON dans la console :

```bash
node tools/audit-ia-coverage.mjs 100 1 --json
```

Pour conserver le rapport JSON dans un autre fichier :

```bash
node tools/audit-ia-coverage.mjs 100 1 --json > audit-ia-100.json
```

### Interprétation rapide

- `effetsSansHandler` : examiner les entrées qui ne sont pas indiquées comme « gérées hors registre » ;
- `offertesJamaisActivees` : indique des capacités visibles par le moteur mais jamais choisies par l’IA pendant l’échantillon ;
- `typesDeChoixJamaisRencontres` : un type absent n’est pas nécessairement un bug, il peut simplement ne pas être apparu avec les decks et graines utilisés ;
- `cartesCastees` : mesure la diversité des cartes effectivement lancées pendant l’auto-jeu.

Un audit sur peu de parties ne constitue pas une preuve de couverture complète. Pour une comparaison entre versions, conserver les mêmes paramètres.

## 7. Utiliser l’environnement IA `createEnv()`

Le module `src/ai/game-env.js` expose un environnement sérialisable destiné à une future politique d’IA ou à un programme d’entraînement externe.

Créer un fichier temporaire `tmp-ai-check.mjs` à la racine :

```js
import { createEnv } from './src/ai/game-env.js';

const env = createEnv({
  adjudicate: 'life',
  maxTurns: 40,
  recordHistory: false,
});

env.reset(1);

const side = env.currentSide();
const observation = env.observe(side);
const actions = env.legalActions(side);

console.log({
  side,
  turn: observation.turn,
  phase: observation.phase,
  actionCount: actions.length,
  firstAction: actions[0]?.id ?? null,
});

if (actions.length > 0) {
  const result = env.step(side, actions[0].id);
  console.log(result);
}

console.log(env.stats());
```

Lancer le contrôle :

```bash
node tmp-ai-check.mjs
```

Puis supprimer le fichier temporaire :

```bash
rm tmp-ai-check.mjs
```

Sous PowerShell :

```powershell
Remove-Item tmp-ai-check.mjs
```

Le contrat principal est :

```js
env.reset(seed, options);
env.currentSide();
env.observe(side);
env.legalActions(side);
env.step(side, actionId);
env.stats();
```

L’observation est conçue pour ne pas révéler la main adverse ni l’ordre des bibliothèques. Les identifiants d’action sont stables et ne doivent pas être remplacés par des `uid` internes au moteur.

## 8. Paramètres utiles pour les expériences

Les options importantes de l’environnement sont :

- `maxTurns` : nombre maximal de tours ;
- `maxDecisionsPerTurn` : garde-fou contre les boucles de décision ;
- `maxSteps` : nombre maximal d’étapes ;
- `adjudicate: 'life'` : départage à la limite de tours par les points de vie ;
- `adjudicate: 'none'` : partie nulle à la limite de tours ;
- `recordHistory: false` : réduit le coût mémoire et le temps de sérialisation ;
- `decks` : decks spécifiques des camps `player` et `ai` ;
- `firstPlayer` : camp qui commence ;
- `deckSize` et `basicCount` : réglages des decks de test.

Pour mesurer une optimisation, modifier un seul paramètre à la fois et conserver les mêmes graines. Noter la version Git, le système, la version Node.js, le nombre de parties et la graine de départ.

## 9. Procédure recommandée avant et après une optimisation

### Avant la modification

```bash
git status
git rev-parse --short HEAD
node --version
npm test
node tools/bench-selfplay.mjs 100 1
node tools/audit-ia-coverage.mjs 100 1 --json > audit-avant.json
```

### Après la modification

```bash
git diff --stat
npm test
node tools/bench-selfplay.mjs 100 1
node tools/audit-ia-coverage.mjs 100 1 --json > audit-apres.json
```

Comparer les rapports JSON avec un outil de comparaison de fichiers. Une optimisation est intéressante si elle améliore le temps ou le débit sans augmenter les erreurs, les parties bloquées ou les refus du moteur.

Sous Linux/macOS :

```bash
diff -u audit-avant.json audit-apres.json
```

Sous PowerShell :

```powershell
Compare-Object (Get-Content audit-avant.json) (Get-Content audit-apres.json)
```

## 10. Problèmes fréquents

### `node: command not found`

Node.js n’est pas installé ou n’est pas présent dans le `PATH`. Installer Node.js LTS puis ouvrir un nouveau terminal.

### Le test s’arrête sur une erreur

Relancer uniquement le fichier indiqué dans la trace :

```bash
node tests/nom-du-test.mjs
```

Conserver la version Git et la sortie complète de l’erreur avant toute modification.

### `npm test` ne fonctionne pas dans un terminal Windows

La commande `npm test` utilise une boucle shell de type Bash. Dans ce cas, lancer les tests ciblés directement avec `node`, ou utiliser Git Bash/WSL. Pour exécuter tous les tests avec PowerShell :

```powershell
Get-ChildItem tests -Filter *.mjs | Sort-Object Name | ForEach-Object {
  Write-Host "=== $($_.Name) ==="
  node $_.FullName
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

### Le benchmark est trop lent

Commencer avec peu de parties :

```bash
node tools/bench-selfplay.mjs 5 1
```

Désactiver les programmes lourds en arrière-plan et comparer toujours sur la même machine lorsque la performance est le critère étudié.

### Le nombre de cartes ou de choix couverts varie

L’auto-jeu est dépendant des graines, des decks et des décisions. Augmenter le nombre de parties et conserver les mêmes graines avant/après comparaison.

## 11. Limites actuelles à connaître

L’environnement IA actuel ne couvre pas encore toutes les fenêtres de décision du moteur. Les sources de mana spéciales ne sont pas toutes proposées comme actions et `simulate()` renvoie `null`. Un seul environnement doit être utilisé par processus à cause de l’horloge aléatoire et du bus d’événements globaux du moteur.

## 12. Entraînement champion / challenger intégré

Le paquet `ia-training/` est maintenant intégré au dépôt. Il contient :

- une politique linéaire pondérée (`ia-training/policy/`) ;
- un moteur de matchs appariés avec échange des camps (`ia-training/training/match.js`) ;
- l’évolution `(1+lambda)` avec criblage, confirmation Wilson et archive des anciens champions ;
- un optimiseur sep-CMA-ES (`ia-training/training/optimizers/`) ;
- des tests unitaires et des bancs synthétiques ;
- un test d’intégration contre le véritable `src/ai/game-env.js`.

Le branchement utilisé est le suivant :

```text
ia-training/training/run.js
        |
        +--> workers Node.js
        |       |
        |       +--> ia-training/policy/policy.js
        |       +--> ia-training/training/match.js
        |       +--> src/ai/game-env.js  <-- createEnv()
        |
        +--> champion.json / archive.json / history.jsonl
```

Le catalogue des caractéristiques est volontairement identique entre `ia-training/policy/catalog.js` et `src/ai/catalog.js`. Le lanceur importe `createEnv` depuis le moteur grâce à l’option `--env`; il n’y a donc pas de copie parallèle des règles du jeu.

### Tester le paquet d’entraînement

Depuis la racine du dépôt :

```bash
# Tests propres au paquet ia-training
npm run test:ia-training

# Test de branchement sur le vrai moteur MoxToGame
npm run test:ai-integration

# Tous les tests du moteur et de l’entraînement
npm run test:all
```

Le test d’intégration lance quatre parties appariées avec la politique par défaut et vérifie que l’environnement avance sans action illégale.

### Lancer une courte expérience de validation

Ne pas commencer par les valeurs par défaut sur un PC lent : une génération complète peut lancer beaucoup de parties. Utiliser d’abord une expérience courte et écrire les sorties dans `.ia-training/`, dossier ignoré par Git :

```bash
mkdir -p .ia-training/smoke
node ia-training/training/run.js \
  --env ./src/ai/game-env.js \
  --champion .ia-training/smoke/champion.json \
  --history .ia-training/smoke/history.jsonl \
  --archive .ia-training/smoke/archive.json \
  --workers 1 \
  --generations 1 \
  --lambda 2 \
  --screen 4 \
  --games 10 \
  --min-games 5 \
  --seed 1 \
  --sigma 0.5
```

La même commande est disponible via npm, en transmettant les options après `--` :

```bash
npm run train -- \
  --champion .ia-training/smoke/champion.json \
  --history .ia-training/smoke/history.jsonl \
  --archive .ia-training/smoke/archive.json \
  --workers 1 --generations 1 --lambda 2 --screen 4 --games 10 --min-games 5
```

Sous Windows PowerShell, utiliser `New-Item` pour créer le dossier et écrire les options sur une seule ligne :

```powershell
New-Item -ItemType Directory -Force .ia-training\smoke | Out-Null
npm run train -- --champion .ia-training\smoke\champion.json --history .ia-training\smoke\history.jsonl --archive .ia-training\smoke\archive.json --workers 1 --generations 1 --lambda 2 --screen 4 --games 10 --min-games 5
```

Le paramètre `--env ./src/ai/game-env.js` est déjà inclus dans le script npm `train`. Si aucun fichier champion n’existe, le paquet démarre avec les poids par défaut. Le fichier `history.jsonl` contient une ligne JSON par génération et indique notamment le meilleur taux du criblage, le taux de confirmation, la borne de Wilson, le pas et la promotion éventuelle.

### Lancer un entraînement réel

Après la validation courte, augmenter progressivement le budget :

```bash
mkdir -p .ia-training/run-001
node ia-training/training/run.js \
  --env ./src/ai/game-env.js \
  --champion .ia-training/run-001/champion.json \
  --history .ia-training/run-001/history.jsonl \
  --archive .ia-training/run-001/archive.json \
  --workers 8 \
  --generations 20 \
  --lambda 6 \
  --screen 80 \
  --games 300 \
  --min-games 150 \
  --seed 1 \
  --sigma 0.5
```

Options principales :

- `--workers` : nombre de workers Node.js ; commencer avec le nombre de cœurs physiques, pas forcément le nombre de threads logiques ;
- `--generations` : nombre de générations ;
- `--lambda` : nombre de challengers par génération ;
- `--screen` : budget de parties du criblage ;
- `--games` : budget de confirmation du meilleur challenger ;
- `--min-games` : minimum requis avant qu’une promotion soit possible ;
- `--seed` : graine de reproduction de l’expérience ;
- `--sigma` : amplitude initiale des mutations ;
- `--simulate` : active le score d’état prospectif, mais `MoxToGame` renvoie actuellement `null` pour `simulate`, donc ce mode n’apporte pas encore de signal au moteur réel.

Le processus utilise une politique champion/challenger : les challengers sont d’abord criblés, puis le meilleur est confirmé sur des graines fraîches avec un test séquentiel de Wilson. Un challenger confirmé est comparé à l’archive avant promotion afin de limiter la dérive.

### Reprendre une expérience

Pour reprendre une expérience, réutiliser le même chemin `--champion` et les mêmes chemins d’historique et d’archive. Le programme relit le champion et l’archive au démarrage. Il faut conserver la même version du code, le même catalogue et noter la graine utilisée ; changer le code du moteur en cours de route rend les comparaisons moins fiables.

### CMA-ES et bancs synthétiques

Le paquet contient aussi une implémentation sep-CMA-ES réutilisable et des bancs synthétiques :

```bash
node --test ia-training/test/run-cma.test.js ia-training/test/sepcma.test.js
node ia-training/bench/synthetic-fixed.js
node ia-training/bench/cma-vs-engine-mock.mjs
```

Ces bancs valident l’optimiseur, mais ne mesurent pas la difficulté réelle de MoxToGame. Les réglages de production doivent être calibrés sur le vrai moteur avec `src/ai/game-env.js`.

Pour préparer un entraînement externe, consulter également :

- [`docs/IA-ENV.md`](docs/IA-ENV.md)
- [`src/ai/catalog.js`](src/ai/catalog.js)
- [`src/ai/game-env.js`](src/ai/game-env.js)
- [`tools/audit-ia-coverage.mjs`](tools/audit-ia-coverage.mjs)
- [`tools/bench-selfplay.mjs`](tools/bench-selfplay.mjs)
- [`ia-training/README.md`](ia-training/README.md)
- [`ia-training/policy/policy.js`](ia-training/policy/policy.js)
- [`ia-training/training/run.js`](ia-training/training/run.js)
- [`tests/test-ia-training-integration.mjs`](tests/test-ia-training-integration.mjs)

## Résumé des commandes

```bash
# Tous les tests
npm test
npm run test:ia-training
npm run test:ai-integration
npm run test:all

# Tests IA ciblés
node tests/test-v12-91-ia-decisions-legales.mjs
node tests/test-v12-92-banc-selfplay.mjs
node tests/test-v12-152-ia-env-contrat.mjs
node tests/test-v12-153-ia-env-actions.mjs

# Benchmark : 50 parties
npm run bench

# Benchmark personnalisé
node tools/bench-selfplay.mjs 100 1

# Audit de couverture
node tools/audit-ia-coverage.mjs 100 1

# Audit JSON
node tools/audit-ia-coverage.mjs 100 1 --json > audit-ia.json

# Entraînement court branché sur le vrai moteur
npm run train -- --champion .ia-training/champion.json --history .ia-training/history.jsonl --archive .ia-training/archive.json --workers 1 --generations 1 --lambda 2 --screen 4 --games 10 --min-games 5
```
