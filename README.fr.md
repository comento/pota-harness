# Pota Harness

Pota Harness est un plugin de harness multi-agent économe en tokens pour Claude Code, Codex / ChatGPT Desktop et la CLI Antigravity.

[English](README.md)

L'idée centrale est de conserver des comportements utiles d'agent harness : hooks, état persistant, planification explicite, délégation ciblée et gardes au moment de l'arrêt. Pota ne fait pas des boucles répétées de vérification TDD le comportement par défaut. Il découpe plutôt le travail en petits module tasks et prouve chaque task avec deux verification gates.

1. Module acceptance verification : prouve le contrat du module modifié.
2. Surface integration verification : prouve le comportement via une surface réelle, comme CLI, HTTP, navigateur ou artefacts de fichiers.

Avant qu'un task ne modifie un état externe, Pota enregistre et exécute le dry-run ou check mode disponible le plus proche. La vérification est bornée : chaque task reçoit deux verification passes par défaut, puis l'agent enregistre un blocker ou divise le task au lieu de continuer une boucle ouverte.

Pota traite aussi la préparation des outils comme une partie du travail. LSP, typecheck, lint, dry-run et verification tools sont vérifiés par rapport au stack du repository. Une installation exige une approbation explicite et un installer pris en charge et épinglé ; sinon un blocker est signalé.

## Install

Pota est un plugin pour Claude Code, Codex (y compris ChatGPT Desktop) et la CLI Antigravity. La racine de ce dépôt est le plugin, et la branche `main` est la version publiée. Chaque host installe, met à jour et supprime sa propre copie avec ses propres commandes de plugin, et cette copie est le runtime du host : ses hooks, ses skills et la CLI s'exécutent depuis elle. Les copies de différents hosts peuvent avoir des versions différentes ; Pota ne les compare pas. Le goal state de `~/.pota/projects/` est partagé par tous les hosts.

Une fois Pota installé sur un host, `SessionStart` vérifie en arrière-plan au plus toutes les 6 heures (avec backoff exponentiel de 1 h à 24 h en cas d'échec) et exécute l'auto-update **uniquement pour le plugin Pota installé sur le host courant** via la commande de plugin propre à ce host. Il n'installe jamais Pota sur un host où il n'est pas installé, ne rétrograde jamais et ne s'exécute jamais depuis un checkout local du dépôt. Lorsqu'une mise à jour réussit, la session suivante affiche un avis unique invitant à redémarrer la session pour appliquer la nouvelle version (pour Codex, réapprouvez aussi les hooks dans `/hooks` si nécessaire). L'état est stocké dans `~/.pota/plugin-update/`, `pota doctor` affiche la ligne de résumé `plugin-auto-update:`, et `POTA_PLUGIN_AUTO_UPDATE=0` (ou `false`, `off`, `no`) ou `"pluginAutoUpdate": false` dans `~/.pota/config.json` le désactive.

### Claude Code

```sh
claude plugin marketplace add comento/pota-harness
claude plugin install pota@pota-harness
```

Dans une session, les mêmes étapes sont `/plugin marketplace add comento/pota-harness` puis `/plugin install pota@pota-harness`. Par défaut, Claude Code ne met pas à jour automatiquement les marketplaces tiers ; une fois installé, l'auto-update de `SessionStart` de Pota exécute ces commandes en arrière-plan, ou vous pouvez mettre à jour à la main puis redémarrer la session :

```sh
claude plugin marketplace update pota-harness
claude plugin update pota@pota-harness
```

Désinstaller :

```sh
claude plugin uninstall pota@pota-harness
claude plugin marketplace remove pota-harness
```

### Codex

```sh
codex plugin marketplace add comento/pota-harness
```

Ensuite, dans la TUI de Codex :

1. Ouvrez `/plugins`, choisissez le marketplace `pota-harness`, installez `pota` et démarrez une nouvelle session.
2. Ouvrez `/hooks` et approuvez les cinq hooks de Pota. Codex n'exécute pas les hooks d'un plugin avant leur approbation, et l'approbation est liée au contenu des hooks : il faut donc les approuver de nouveau dans `/hooks` après chaque mise à jour. Sans approbation, aucune session ne reçoit la ligne `Pota CLI:`, et les skills de Pota vous signalent que les hooks de Pota sont inactifs.

Le plugin enregistre aussi le serveur MCP local `pota-dag` (`.codex-plugin/mcp.json`), qui affiche le [panneau DAG](#dag-panel) dans Codex et ChatGPT Desktop.

Pour mettre à jour à la main, lancez `codex plugin marketplace upgrade pota-harness`, puis approuvez de nouveau les hooks dans `/hooks` (lorsqu'il est installé, l'auto-update de `SessionStart` de Pota l'exécute aussi en arrière-plan et affiche un avis unique à la session suivante pour redémarrer et réapprouver les hooks dans `/hooks` si nécessaire). Pour désinstaller, ouvrez le plugin dans `/plugins` et choisissez "Uninstall plugin". Ces étapes Codex suivent la documentation et le code source de Codex ; elles n'ont pas encore été exécutées sur une vraie installation de Codex.

### Antigravity CLI

```sh
agy plugin install https://github.com/comento/pota-harness
```

Relancez la même commande pour mettre à jour à la main (lorsqu'il est installé, l'auto-update de `SessionStart` de Pota l'exécute aussi en arrière-plan) ; la documentation d'Antigravity indique qu'une réinstallation remplace la copie installée. Désinstallez avec `agy plugin uninstall pota`. `agy` 1.5.6 ou plus récent est recommandé. Seule la CLI Antigravity est prise en charge ; l'IDE Antigravity ne l'est pas. Le plugin enregistre aussi le serveur MCP local `pota-dag` (`mcp_config.json` à la racine), qui affiche le [panneau DAG](#dag-panel).

### What each host gets

| | Claude Code | Codex / ChatGPT Desktop | Antigravity CLI |
| --- | --- | --- | --- |
| Skills | `/pota:pota-consult`, `/pota:pota-plan`, `/pota:pota-work`, `/pota:pota-review`, `/pota:pota-memory` | `$pota-consult`, `$pota-plan`, `$pota-work`, `$pota-review`, `$pota-memory`, `$pota-dag` | `/pota-consult`, `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory`, `/pota-dag` |
| Hooks | SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, Stop, SubagentStop | SessionStart, UserPromptSubmit, PostToolUse, Stop, SubagentStop (après approbation dans `/hooks`) | SessionStart, PreInvocation (contexte du prompt), PostToolUse, Stop ; pas de SubagentStop |
| Agents `explorer`, `designer`, `worker` | oui (plugin agents `pota:explorer`, `pota:designer`, `pota:worker`) | fichiers de rôle (`skills/pota-work/roles/`) que l'orchestrator place au début du prompt de dispatch, car un plugin Codex ne peut pas enregistrer d'agents | oui (`agents/` dans le plugin) |
| Panneau DAG | volet mod, ouvert avec la commande mod `/dag` | MCP App (serveur `pota-dag`), ouverte avec `$pota-dag` | MCP App (serveur `pota-dag`), ouverte avec `/pota-dag` |

Les noms d'agent de `invoke_subagent` côté Antigravity et l'approche par fichiers de rôle de Codex n'ont pas encore été exécutés dans une session réelle ; seul le traitement des trois agents par `agy plugin validate` a été vérifié.

### Coming from the npm install (1.x)

Pota 2.x n'est pas publié sur npm et n'a pas de commande globale `pota`. Le paquet npm `@comento/pota-harness` s'arrête à 1.5.0, qui affiche seulement ces instructions d'installation, et le paquet est marqué deprecated.

1. Claude Code uniquement : supprimez d'abord le plugin 1.x avec `claude plugin uninstall pota@pota --scope user`.
2. **Installez le plugin sur chaque host que vous utilisez.** La suppression ci-dessous se fait host par host, et un host resté sur l'installation 1.x ne peut plus se mettre à jour une fois la part d'un autre host supprimée : ses mises à jour, automatiques comprises, sont refusées avec « Managed artifact was modified ».
3. Démarrez une session. Quand le démarrage de session du plugin trouve l'ownership manifest 1.x (`~/.pota/install/lifecycle.json`), il supprime la partie de ce host de l'installation 1.x dans un processus en arrière-plan et le signale ; redémarrez la session une fois. La session suivante indique le résultat une fois. Le runtime 1.x partagé, `~/.pota/update/` et le manifest ne sont supprimés qu'une fois qu'il ne reste plus la partie d'aucun host.

La suppression efface seulement les fichiers et répertoires que le manifest 1.x enregistre et dont le digest n'a pas changé, ainsi que les sections propres à Pota du `config.toml` de Codex. Elle conserve `~/.pota/projects/` (goal state), `~/.pota/config.json`, `~/.pota/tools/comment-checker/`, chaque fichier que vous avez modifié (signalé comme conservé), tout ce que le manifest n'enregistre pas, et le paquet npm global (supprimez-le avec `npm uninstall -g @comento/pota-harness`). Elle refuse, ne supprime rien pour ce host et en donne la raison quand :

- un répertoire sur l'un des chemins du host est un symlink (`symlinked-path` ; supprimez à la main les chemins indiqués) ;
- l'enregistrement du host ne peut pas être retiré sans risque (`host-unregister-failed`) : la CLI `claude` est absente ou échoue, ou le `config.toml` de Codex contient des sections Pota impossibles à identifier sans risque ou dont la réécriture modifierait d'autres sections ;
- le manifest est invalide, a un schema non pris en charge, pointe hors des chemins attendus, ou une transaction d'installation 1.x a été interrompue (`manifest-invalid`, `manifest-unsupported-schema`, `target-outside-allowlist`, `transaction-pending`). Si vous avez installé 1.x avec `CODEX_HOME`, `CLAUDE_HOME`, `ANTIGRAVITY_HOME`, `ANTIGRAVITY_CLI_HOME` ou `CODEX_CONFIG_PATH`, définissez les mêmes valeurs pour le host. Sinon, tant que la part d'aucun host n'a encore été supprimée, lancez `npx @comento/pota-harness@1.5.0 uninstall`, puis redémarrez.

Dès que la part d'un host a été supprimée, l'uninstall de 1.x refuse (« Refusing to uninstall modified managed artifacts ») car le manifest n'est jamais réécrit. L'avis de refus vous demande alors de régler les éléments manuels listés par `doctor`, puis de lancer `node "<pluginRoot>/scripts/pota.mjs" migrate run --host <host>` pour ce host.

Une suppression refusée est retentée après 24 heures et signalée au plus une fois tous les 7 jours. Une installation antérieure à 1.3 n'a pas d'ownership manifest et n'est jamais touchée ; supprimez-la avec `npx @comento/pota-harness@1.5.0 uninstall` avant d'installer le plugin. Pour voir l'état ou lancer vous-même la suppression (`<pluginRoot>` est expliqué plus bas) :

```sh
node "<pluginRoot>/scripts/pota.mjs" doctor
node "<pluginRoot>/scripts/pota.mjs" migrate status
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude --dry-run
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude
```

`POTA_LEGACY_MIGRATION=0` (ou `false`, `off`, `no`) désactive la suppression automatique. Les noms 1.x correspondent en 2.x à :

| 1.x | 2.x |
| --- | --- |
| `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory` | les noms de skill de chaque host dans le tableau ci-dessus |
| `/pota-toolcheck` | demander à l'agent de lancer `pota toolcheck` |
| `/pota-doctor` | `pota doctor` |
| les commandes `install`, `upgrade` et `uninstall` de la CLI et les mises à jour automatiques | les commandes de plugin du host ci-dessus ; la CLI affiche maintenant un renvoi vers cette section et se termine avec exit 2 |

### Running the Pota CLI

Chaque démarrage de session affiche une ligne `Pota CLI:` avec le chemin absolu de `scripts/pota.mjs` dans la copie du plugin de ce host, et l'agent lance les commandes Pota avec ce chemin. `<pluginRoot>` est le parent de ce répertoire `scripts` ; le chemin change quand le host installe une nouvelle version. Dans ce README, `pota <command>` signifie `node "<pluginRoot>/scripts/pota.mjs" <command>`.

## Complexity Triage

Chaque implementation task passe d'abord par complexity triage, avant d'appliquer agent, plugin ou delegated workflow guidance. Le triage est décidé à partir de l'exploration du repository, de la portée attendue du changement et des signaux de risque, sans demander à l'utilisateur les faits découvrables.

- Light Path : changements étroits dans les existing architecture layers. C'est le comportement par défaut. Implémentez directement ou utilisez un `worker` borné, puis conservez le verification gate.
- Heavy Path : new directory/module/layer, new domain model/service/abstraction, security/session/auth, external API/message queue/payment, DB schema/migration, concurrency/transaction/cache changes, cross-domain refactor ou explicit extra-care request.

Le path choisi et sa justification sont enregistrés dans `docs/plan/<topic>.md` quand un plan artifact existe. Même en Light Path, les deux verification gates restent.

Pota choisit le model de chaque task selon sa nature, en quatre tiers avec une valeur par host, et route le reasoning effort ; `Model routing: inherited` dans `MEMORY.md` ou dans le plan désactive la sélection du model par task.

| Tier | Utilisé pour | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- | --- |
| fast | exploration en lecture seule et résumés | `haiku` | `gpt-6-luna` | `flash_lite` |
| balanced | implémentation Light et vérification de routine | `sonnet` | `gpt-6.1-terra` | `flash` |
| stronger | planification, triage, implémentation Heavy, revue, vérification finale | `opus` | `gpt-6-sol` | `pro` |
| strongest | conception Heavy uniquement | `opus` ; `fable` dès une version postérieure à 5.2 | `gpt-6-astra` | `pro` |

Sur Antigravity, l'outil de délégation par défaut `invoke_subagent` ne prend que la valeur du tier et n'a pas d'option d'effort : l'effort est donc enregistré comme `inherited` ; là où l'outil `swarm` existe, il peut au besoin dispatcher un model concret avec un suffixe d'effort. Pota classe aussi les vrais identifiants de model des sessions Antigravity et de `swarm` (les familles Gemini, GPT-OSS et Claude) dans les mêmes quatre tiers pour ses gates. Un task Heavy assigné sans effort appliqué (`inherited`, `not-applied` ou aucun) ne peut pas être terminé par `goal task --status completed` ni par `goal finish`, sauf avec `--allow-inherited-effort <reason>`.

Quand un subagent délégué a terminé et que l'orchestrator a recueilli son rapport final et ses preuves, il est fermé ou libéré lorsque le host dispose d'une action non destructive pour cela ; sinon il est laissé inactif plutôt que tué (le `manage_subagents(kill)` d'Antigravity l'afficherait comme `Cancelled`).

## Tool Readiness

`pota toolcheck` inspecte le repository courant pour les stacks JavaScript, TypeScript, Python, PHP, Java, Kotlin, Swift, Go et Rust, puis vérifie les LSP et verification tools correspondants.

```sh
pota toolcheck --root .
pota toolcheck --install --yes --root .
```

- `toolcheck` signale les detected stacks et missing tools. Pour chaque missing tool, il affiche une commande d'installation suggérée ou la raison pour laquelle l'installation automatique est indisponible, et, pour les langages modifiés par le travail, l'agent demande une seule fois s'il faut installer (les autres sont seulement cités dans le rapport final) ; en cas de refus, ou si l'exécution n'est pas interactive, il enregistre un blocker.
- `toolcheck --install` exige une approbation explicite et `--yes` ; un installer non pris en charge renvoie le résultat canonique `installer-unavailable` sans s'exécuter.
- Les plans Pota enregistrent detected stack, required tools, install commands et blockers.
- Un LSP server manquant n'est pas une raison valable pour ignorer precise codebase exploration tant qu'une installation ou un fallback symbol-aware équivalent n'a pas été tenté.

## Dry-Run And Loop Policy

- Migrations et database changes utilisent `--pretend`, dry-run, schema diff, rollback feasibility checks ou l'équivalent repository-native le plus proche avant les commandes write/apply.
- Package, release, infrastructure, deployment, code generation et formatting work utilisent check, plan, diff, validate ou dry-run modes avant de modifier l'état quand c'est disponible.
- Si aucun dry-run n'existe, le plan l'enregistre et choisit la plus petite commande réversible ou le test artifact disponible.
- Si une verification gate échoue, Pota diagnostique une fois, réduit ou divise le task, puis relance les deux gates.
- Après deux verification passes échouées pour le même task, Pota enregistre le blocker dans `docs/plan/<topic>.md` au lieu de continuer une boucle répétée.

## Model Guidance

Pota applique des ajustements spécifiques uniquement aux modèles Claude-family et Codex-family.

- Claude-family : utile pour long context, policy interpretation et plan/evidence review.
- Codex-family : utile pour small implementation tasks, explicit file edits, command-based verification et bounded `worker` tasks.

Les détails se trouvent dans le plugin installé sous `pota://docs/model-guidance/README.md`, `pota://docs/model-guidance/claude.md` et `pota://docs/model-guidance/codex.md`.

## Repository Artifacts

Le harness crée et maintient ces fichiers à la racine du repository cible.

- `MEMORY.md` : index court de persistent domain knowledge : une ligne par note sous `## Domain Knowledge` (`- [<name>](docs/memory/<name>.md): <summary>`), plus la `## Policy` du dépôt.
- `docs/memory/*.md` : connaissances détaillées par domaine. Chaque note commence par une ligne `Summary:` (120 caractères au maximum) que l'index et le hook affichent. Une note peut ajouter une ligne facultative `Paths:` après `Summary:`.
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/state.json` : état active goal/task/evidence dans user-home, isolé par projet et worktree, pour la reprise et les scoped stop gates. Le working tree ne possède pas le runtime state.
- `PLAN.md` : index court des plans de travail : une ligne de 200 caractères au plus par plan sous `## Active Plans` et `## Completed Plans`. Les règles de planification vivent dans le skill `pota-plan`, pas dans `PLAN.md`.
- `docs/plan/*.md` : detailed execution plans.
- `docs/plan/ARCHIVE.md` : anciennes entrées terminées déplacées hors de `PLAN.md` par `pota plan index --archive`, de la plus récente à la plus ancienne, plus le corps d'une section legacy `## Planning Rules` sous `## Legacy Planning Rules`. Les lignes de liste avant son premier titre `## ` comptent toujours comme indexées.
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/history.jsonl` : un enregistrement de synthèse par goal terminé ou annulé (les 200 plus récents par worktree) pour `goal stats --history`.

Gardez `## Completed Plans` de la plus récente à la plus ancienne. `pota plan index` déplace un plan dont toutes les cases sont cochées de `## Active Plans` vers le début de `## Completed Plans`. `pota plan index --archive` conserve les 20 premières entrées et déplace le reste vers `docs/plan/ARCHIVE.md` sans rien supprimer ; une liste tenue de la plus ancienne à la plus récente archiverait donc les plans les plus récents. Vérifiez d'abord avec `--dry-run`. Les `MEMORY.md`/`PLAN.md` existants fonctionnent sans migration : `init` ne les réécrit jamais et `check` signale l'ancien format uniquement par des warnings.

Au `SessionStart`, le hook indique à l'agent quelles notes de mémoire existent (nom et `Summary:`, ou une seule ligne de noms quand la liste est longue) et, sans goal actif, ajoute une ligne sur l'index des plans : nombre de plans, plans actifs, derniers plans terminés et `docs/plan/ARCHIVE.md` s'il existe. Avec un goal active, paused, blocked ou détenu par une autre session, seule la liste de mémoire est ajoutée, et la capsule d'une autre session n'affiche jamais de noms de plans. Un `UserPromptSubmit` sans goal ajoute seulement une ligne fixe (environ 210 caractères) et ne lit pas le disque ; hors d'un dépôt Git, il n'ajoute rien. Les consignes du démarrage de session couvrent aussi le travail sans test à exécuter (comparer les décomptes avec la source et relire un échantillon) et les exécutions répétées (un élément dont la sortie diffère des autres est retracé jusqu'à cet élément et sa cause au lieu d'être laissé à l'utilisateur). Elles demandent aussi, avant le rapport final, de terminer ce que la demande exige encore et que les outils permettent de faire, et de ne nommer comme restant que ce qui exige une décision de l'utilisateur ou un accès manquant ; `goal finish` affiche le même rappel. Les règles complètes arrivent une fois au `SessionStart`, puis de nouveau quand le host relance `SessionStart` après une compaction ou une reprise. Le hook lit uniquement les fichiers d'index et les listes de répertoires, jamais le corps des notes, et n'écrit rien ; un dépôt sans notes ni plans reçoit la même sortie qu'avant.

Avant `goal finish`, `pota-work` consigne une décision de memory promotion par goal dans l'Evidence du plan : `Memory promotion: docs/memory/<domain>.md` quand le goal a produit une connaissance réutilisable du dépôt, sinon `Memory promotion: none: <reason>`. La décision est obligatoire ; écrire une note est facultatif. Quand un goal se termine et que son fichier de plan n'a pas de ligne `Memory promotion:` renseignée, `goal finish` et `goal complete` affichent un rappel d'une ligne sur stderr sans changer l'exit code ni stdout.

Les fichiers racine restent courts et les détails vont sous `docs/`, afin que les agents ne lisent que le contexte nécessaire.

Pour économiser les tokens, définissez d'abord un test contract couvrant exigences, invariants, limites et modes d'échec. Prenez le tool exit code de `goal verify -- <argv>` comme autorité, résumez les succès et n'élargissez le contexte qu'en cas d'échec. Inspectez le package lifecycle et exécutez normalement `npm pack --dry-run`. Les scripts content-producing ou inconnus ne doivent jamais utiliser `--ignore-scripts`; utilisez-le seulement si les scripts sont absents ou prouvés content-neutral et si la preuve du full check reste valide.

## Commands

Ci-dessous, `pota <command>` signifie `node "<pluginRoot>/scripts/pota.mjs" <command>`, avec le chemin de la ligne `Pota CLI:` du démarrage de session (voir [Running the Pota CLI](#running-the-pota-cli)).

- `pota doctor [--json]` : diagnostic en lecture seule de cette copie du plugin et de `~/.pota` : version, `pluginRoot`, Node.js (18 ou plus récent), écriture possible dans `POTA_HOME`, accord des quatre surfaces de version de cette copie, fichiers requis, installation 1.x (`none`, `present <version>` ou `blocked <reason>`), dernier rapport de suppression par host avec les chemins conservés et les commandes manuelles, et lignes d'état non bloquantes `agy-delegation:`, `plugin-auto-update:` et `comment-checker:`. Il ne compare jamais les copies des autres hosts. Exit 1 si un contrôle échoue, 2 pour une erreur d'usage.
- `pota agy status|allow|decline` : affiche ou enregistre si `designer` peut envoyer du travail de design à Google Gemini via `agy` sur Claude Code ([détails](#gemini-delegation-from-claude-code)).
- `pota migrate status|run [--host claude|codex|antigravity] [--all] [--dry-run] [--json]` : lance à la main la suppression de l'installation 1.x. `status` montre ce que ferait une exécution et les derniers rapports ; `run` exige `--host <host>` ou `--all` (tous les hosts, y compris ceux qui n'ont pas encore le plugin), et `--dry-run` montre le plan sans rien changer. Exit 1 si la suppression est refusée, 2 pour une erreur d'usage.
- `pota toolcheck` : détecte repository stacks et vérifie required tools ; seul un installer approuvé et pris en charge s'exécute, sinon `installer-unavailable`.
- `pota cleanup --root <repo>` : signale par défaut, en lecture seule, les résidus legacy `.pota` locaux au projet. `--yes` migre/réconcilie le valid active state vers le stockage user-home, supprime uniquement les résidus connus state/lock/tool, préserve les fichiers inconnus et ne supprime le répertoire que s'il est vide.
- `pota memory check|index [--root <repo>]` : `check` compare `MEMORY.md` à `docs/memory/*.md` et affiche un rapport JSON ; il sort avec 1 en cas de notes non indexées, dead links, doublons, résumés périmés, caractères de contrôle dans les résumés ou chemins non sûrs, et les warnings n'échouent qu'avec `--strict`. Les entrées sont les lignes de liste sous `## Domain Knowledge` (ou toutes les lignes de liste d'un ancien fichier sans cette section) ; un lien vers une note dans une autre section est une mention que `index` ne réécrit jamais. `index` ajoute les notes manquantes et, si le `Summary:` a changé, remplace seulement le résumé après le lien (une ligne à plusieurs liens reste telle quelle) ; il ne supprime que les lignes placeholder de Pota exactement identiques dans cette section, jamais d'entrées ni de dead links, et conserve le reste octet pour octet. `--dry-run` donne un aperçu. Si le point d'insertion est dans un bloc de code non fermé, `index` n'écrit rien et sort avec 1 avec `unclosed-fence`. Les erreurs d'usage sortent avec 2 ; `pota memory` sans sous-commande affiche toujours le guide.
- `pota plan check|index [--archive] [--root <repo>]` : la même chose pour `PLAN.md` et `docs/plan/*.md`, dont les entrées sont les lignes de liste sous les titres `## ` finissant par `Plans` (comme `## Superseded Plans`). `index` place un plan dont toutes les cases sont cochées en tête de `## Completed Plans` et tout autre plan dans `## Active Plans` ; seul `--archive` déplace des lignes vers `docs/plan/ARCHIVE.md` : les entrées terminées au-delà des 20 plus récentes, avec leurs paragraphes indentés, et le corps d'une section legacy `## Planning Rules`. `check` avertit quand `## Completed Plans` dépasse 20 entrées ou qu'une section legacy `## Planning Rules` subsiste.
- `pota goal ...` : gère le goal du dépôt (`pota goal --help`). `goal stats --history [--limit N]` agrège les goals terminés du dépôt sur tous ses worktrees : nombres completed/cancelled, médiane et p90 de durée, médianes de tasks et de receipts, taux de reruns, décisions de memory promotion, un `trend` older/newer dès 4 goals terminés et les goals récents ; sans historique il affiche `{"schemaVersion":1,"scope":"repository","goals":0}`. `completionCriteria` (`goal start --criteria`) est `advisory` : Pota l'enregistre sans l'imposer, et la complétion dépend uniquement des preuves requises. `goal gate --task <id> --on|--off [--reason <text>]` pose ou lève une porte d'approbation manuelle sur un task qui n'est ni active ni completed. Un task gated n'est jamais démarré automatiquement ni présenté comme le travail à poursuivre : `goal ready` le liste sous `gated` (une clé qui n'apparaît que lorsqu'une porte existe) au lieu de `ready`, et lorsqu'il ne reste que des tasks gated, le contexte du hook indique que le goal attend l'approbation de l'utilisateur. Seul l'utilisateur lève une porte, avec `goal gate --off`, avec `goal task --task <id> --status active --approve-gate` ou depuis le panneau DAG. Les portes vivent dans le goal state partagé : elles ne sont donc appliquées que si chaque host qui travaille sur le dépôt exécute la version 2.3.0 ou plus récente. `goal retry --task <id>` remet un task `blocked` à `pending` et efface son blocker, son enregistrement de dispatch (agent, effort, model, effective model, host) et ses receipts (il faut réenregistrer les deux vérifications pour le terminer) pour que l'orchestrator l'envoie à un nouveau worker ; route, kind, porte d'approbation, evidence requise, receipts des autres tasks et tasks terminés restent inchangés. Un goal bloqué par le blocker de ce task redevient `active` et, s'il n'y a aucun task actif, le premier task prêt est activé (ceux avec une porte attendent toujours) ; si rien ne peut s'exécuter, le goal est de nouveau bloqué avec le motif d'un task bloqué restant. Un goal bloqué à la main avec `goal block` n'est pas débloqué par retry (`goal resume` est nécessaire) ; un goal `paused` reste en pause. Tout autre statut de task est refusé.
- `pota-memory` : explore domain knowledge et met à jour `MEMORY.md`.
- `pota-consult` : mène une consultation en lecture seule et sans goal lorsque les objectifs, l'UX ou les critères de vérification sont flous ; sépare les contraintes strictes du `How` hérité, recueille les observations du monde réel et la répartition entre vérification machine et jugement humain, puis passe le relais à `pota-plan` -> conception -> `pota-work` -> `pota-review`.
- `pota-plan` : crée un decision-complete plan sous `docs/plan/`.
- `pota-work` : exécute le prochain module task du `PLAN.md` courant avec deux verification gates.
- `pota-review` : relit completed tasks par rapport au plan, memory et evidence.
- `pota-dag` : ouvre seulement le [panneau DAG](#dag-panel) ; elle ne planifie pas, n'édite pas et ne modifie jamais le goal state.

Pota n'écrit que sous `POTA_HOME` (par défaut `~/.pota`) et jamais dans sa copie du plugin. Codex lie l'approbation des hooks au contenu du plugin : une copie qui se modifierait elle-même perdrait son approbation. Les fichiers de plugin d'un host ne sont installés, mis à jour et supprimés que par les commandes de plugin de ce host.

Le même guide `SessionStart` porte quatre règles qui ne demandent ni plan ni goal. Une modification d'un format stocké ou d'un schéma, d'un contrat public CLI/API ou de plus de 3 fichiers environ compte comme non-trivial. Avant la première modification d'un format stocké, d'un CLI/API public ou d'une règle de limite ou de validation, l'agent énumère les choix que la demande ne précise pas avec ses valeurs par défaut et demande une fois s'il peut continuer. Pour un format stocké, il demande aussi directement quels autres programmes lisent le fichier et ce qu'ils exigent inchangé, et si l'utilisateur lui laisse le choix, il prend celui qui modifie le moins la structure existante du fichier. Une règle que l'utilisateur énonce dans la conversation, même si le code la respecte déjà, est consignée en une ligne avec sa raison, dans le fichier de notes que désignent les instructions du projet ou, à défaut, sous `## Decisions` dans le `MEMORY.md` racine. Une demande qui supprimerait ou assouplirait un comportement fixé par un test ou une décision consignée est d'abord signalée à l'utilisateur ; un test qui le fixe vaut consignation et, si l'utilisateur s'en remet à ce qui a été décidé, le comportement fixé est conservé. Un échec dû à l'environnement et antérieur au changement est consigné sous `## Environment` avec la commande qui l'évite. Quand une session sans goal modifie plus de 3 fichiers, Pota le signale une fois et renvoie à `pota-plan` : `PostToolUse` compte les appels aux outils d'édition, et le `UserPromptSubmit` suivant compte aussi les fichiers que git signale comme modifiés depuis le début de la session, si bien que les modifications par shell sont vues. Il ne bloque jamais. Quand la transcription de la session se trouve à côté de celles d'autres sessions du même checkout (Claude Code), Pota ajoute une ligne portant la demande d'une autre session : au `SessionStart` si la session précédente s'est arrêtée en plein tour sans plan en laissant des modifications, et une fois sur n'importe quel hook si une autre session a écrit après le début de celle-ci, afin que deux sessions modifiant un même checkout relisent ce dont elles dépendent et relancent les tests avant de rendre compte.

## Pota Home And Settings

Pota garde ses données sous `POTA_HOME` (par défaut `~/.pota`), partagé par les copies du plugin de tous les hosts.

```text
~/.pota/
  projects/                 goal state
  config.json               user settings ("commentChecker", "modelCeiling", "pluginAutoUpdate")
  tools/comment-checker/    binaire comment-checker (release fixée)
  plugin-update/            état de plugin auto-update, locks et avis uniques
  migration/                rapports et état de la suppression de l'installation 1.x
  hosts/antigravity/        fichiers de session Antigravity (messages de hooks en attente du prochain prompt)
  hosts/antigravity-dag/    workspaces.json : workspaces récemment actifs pour la MCP App DAG (Antigravity et Codex)
  install/, update/         laissés par l'installation npm 1.x jusqu'à la fin de sa suppression
```

- Réglages 1.x : `"autoUpgrade"` dans `config.json` est ignoré ; Pota ne met plus à jour une installation npm 1.x lui-même.
- Plugin auto-update : lorsque Pota est installé sur un host, `SessionStart` lance un contrôle détaché en arrière-plan au plus toutes les 6 heures (avec backoff exponentiel de 1 h à 24 h en cas d'échec) et met à jour uniquement le plugin Pota installé sur le host courant via la commande de plugin propre à ce host (`claude plugin marketplace update pota-harness` + `claude plugin update pota@pota-harness`, `codex plugin marketplace upgrade pota-harness`, ou `agy plugin install https://github.com/comento/pota-harness`). Il n'installe jamais sur un host non installé, ne rétrograde jamais, ne s'exécute jamais depuis un checkout local du dépôt et n'écrit jamais dans la copie du plugin. L'état, les locks et les avis uniques résident sous `~/.pota/plugin-update/` ; après une mise à jour réussie, la session suivante affiche un avis unique invitant à redémarrer la session (et à réapprouver les hooks dans `/hooks` si nécessaire pour Codex). `pota doctor` affiche la ligne de résumé `plugin-auto-update:`, et `POTA_PLUGIN_AUTO_UPDATE=0` (ou `false`, `off`, `no`) ou `"pluginAutoUpdate": false` dans `~/.pota/config.json` le désactive.
- Vérification des commentaires : après une édition réussie (Claude Code `Write`/`Edit`/`MultiEdit`, Codex `apply_patch` et outils d'édition), le hook PostToolUse exécute [comment-checker](https://github.com/code-yeongyu/go-claude-code-comment-checker) (MIT) sur le texte modifié et, s'il signale des commentaires inutiles, renvoie `decision: "block"` pour que l'agent les supprime ou explique pourquoi ils sont nécessaires. Aucune dépendance npm n'est ajoutée : la première édition de code vérifiée par un hook du host télécharge dans un processus séparé la release fixée v0.8.2 pour la plateforme courante (darwin/linux x64 et arm64, windows x64), vérifie son SHA256 fixé et l'extrait avec le `tar` du système dans `~/.pota/tools/comment-checker/`. Un téléchargement échoué est retenté lors d'une édition ultérieure avec un backoff. Tant qu'un téléchargement n'a pas réussi, les éditions passent sans vérification ; une erreur du vérificateur ou une vérification de plus de 7 secondes passe aussi. `pota doctor` affiche son état sur une ligne, et `POTA_COMMENT_CHECKER=0` (ou `false`, `off`, `no`) ou `"commentChecker": false` dans `~/.pota/config.json` désactive à la fois la vérification et le téléchargement. Les fichiers de configuration (`.yaml`, `.yml`, `.toml`, `.ini`, `.cfg`, `.conf`, `.properties`, `.env*`) ne sont pas vérifiés. Si un hook `PostToolUse` de Claude Code dans le `settings.json` utilisateur ou dans `.claude/settings.json` ou `settings.local.json` du projet nomme déjà une vérification de commentaires, Pota lui laisse la main : ni vérification ni téléchargement, et `pota doctor` affiche `deferred` avec ce fichier. Il en va de même pour les hooks d'autres plugins Claude Code activés, le `hooks.json` de Codex et d'autres plugins Antigravity. `POTA_COMMENT_CHECKER=always` ou `"commentChecker": "always"` conserve la vérification de Pota, et un dépôt peut la désactiver pour ses sessions avec `"env": {"POTA_COMMENT_CHECKER": "0"}` dans `.claude/settings.json`.
- Vérification du main model : lorsque le main model de la session est inférieur au tier stronger, `SessionStart` ajoute une ligne `Pota main model:` et un avis unique. Uniquement pour un goal ayant une task Heavy Path (Quick et Light Path continuent avec le main model), la planification/le triage et la revue finale doivent alors être délégués au tier stronger ou supérieur et enregistrés (la revue avec `goal assign … --kind review`) ; sans cet enregistrement, la complétion de `triage-plan` et `goal finish` sont refusés, sauf avec `--allow-main-model <reason>`. Une valeur de model absente ou non reconnue ne la déclenche jamais. Elle se désactive avec `POTA_MAIN_MODEL_GATE=0`.
- Model ceiling : lorsque le compte ne peut pas ou ne doit pas utiliser les tiers supérieurs (abonnement, politique de l'organisation, usage credits), définissez `POTA_MODEL_CEILING=stronger` (ou `balanced` ; un nom de model tel que `opus` ou `sonnet` convient aussi) ou `"modelCeiling": "stronger"` dans `~/.pota/config.json`. La variable d'environnement est prioritaire, et `config.json` est l'emplacement unique lu de la même façon par tous les hooks et appels de la CLI. `SessionStart` ajoute alors une ligne `Pota model ceiling:`, les tiers au-dessus du ceiling utilisent le model du tier du ceiling, la porte de conception Heavy accepte ce model et la vérification du main model utilise le tier stronger plafonné. Sans réglage, rien ne change ; une valeur invalide n'applique aucun ceiling et est signalée.
- Fallback automatique de model : quand le model d'un subagent délégué est refusé pour une limite d'usage ou un accès manquant (par exemple `fable` à sa limite hebdomadaire), Pota abaisse le plafond de délégation d'un tier pendant cinq heures (strongest vers stronger, stronger vers balanced) et l'agent redélègue sur le model inférieur ; les gates de conception et de model principal l'acceptent sans waiver. Claude Code l'enregistre via un hook `PostToolUseFailure` sur `Agent`/`Task` ; sur Codex et Antigravity, l'agent exécute `pota model unavailable <model>`. `pota model status` et `pota model clear` l'affichent et le lèvent, `pota doctor` affiche `model-fallback:`, et un plafond plus bas fixé par l'utilisateur l'emporte toujours.
- Request brief et steering : un plan Light ou Heavy Path contient un `## Request Brief` (demande d'origine, résultat interprété, périmètre, enregistrements antérieurs (`Prior records`, via `pota plan steering`), hypothèses, exigences implicites, questions ouvertes, journal de steering), et la complétion de `triage-plan` est refusée tant qu'il n'est pas rempli, sauf avec `--allow-no-request-brief <reason>`. Une correction qui conserve les tasks s'enregistre avec `goal steer --kind correction --reason <text>`. Les ajouts, les redirections et les corrections faites une fois toutes les tasks terminées s'enregistrent avec `goal replan --steer <correction|addition|redirect|none> --reason <text>`, afin que le DAG montre le nouveau travail ; `goal replan` conserve une task active absente de la nouvelle liste, sauf si `--drop-active` est passé ; le deuxième steering ou un redirect exige aussi de réécrire `Current request (as of S<n>)`. La complétion de `triage-plan` est aussi refusée tant que le chemin sélectionné et les ids de task du plan ne correspondent pas à la roadmap du goal ou qu'une task restante n'a pas de `route` (appliquez d'abord le plan avec `goal replan --steer none`), sauf avec `--allow-triage-gap <reason>`. `pota goal <command> --help` liste les options d'une commande.
- Claim receipt : quand le Stop gate bloque (ou que le loop guard laisse passer un arrêt) alors que le goal est encore actif, et que la dernière réponse affirme avoir terminé ou que les vérifications passent, le hook ajoute une phrase nommant cette affirmation pour que l'agent la corrige auprès de l'utilisateur ou enregistre la preuve. Il ne change jamais la décision d'arrêt, ignore les blocs de code, le code en ligne et les lignes citées, et lit uniquement le champ `last_assistant_message` de l'hôte (Claude Code ; Codex selon sa documentation ; Antigravity ne le transmet pas). `POTA_CLAIM_RECEIPT=0` le désactive. Dans ce même blocage, si la dernière réponse laisse un point non vérifié sans dire pourquoi, une phrase de plus demande de le vérifier maintenant ou d'en donner la raison ; elle ne bloque jamais à elle seule.
- Memory paths : une note de `docs/memory` peut porter `Paths: <préfixes de chemin relatifs au dépôt ou globs, séparés par des virgules>` sous sa ligne `Summary:` (8 entrées au maximum ; `*` correspond à un segment de chemin, `**` à plusieurs). Après une modification réussie, le hook PostToolUse nomme jusqu'à 3 notes dont les chemins correspondent au fichier modifié, une fois par note et par session ; les autres sont nommées lors des modifications suivantes. `pota memory check` signale les entrées invalides avec `paths-invalid`.
- Heavy plan review : sur le Heavy Path, la task `heavy-design` exige aussi une preuve `planReview`. Un reviewer distinct en lecture seule, sur le tier supérieur, approuve par défaut et ne rejette que pour des blockers confirmés dans les fichiers du dépôt ; une seule nouvelle revue, puis un blocker.
- Escalation et learnings : un worker qui ne peut pas terminer sur son tier commence son rapport final par `ESCALATE: <reason>` et l'orchestrator refait un dispatch un tier au-dessus (en s'arrêtant au model ceiling). Les workers terminent leurs rapports par `LEARNINGS:` ; l'orchestrator les ajoute à `## Learnings` du plan, les transmet aux tasks suivantes et s'en sert pour la décision de promotion en mémoire.
- Rapports de progression : au début et à la fin de chaque task, un bloc `Pota progress:` (la feuille de route, ce qui est terminé avec sa preuve, et la suite) est affiché et l'agent le relaie à l'utilisateur, de sorte que le travail reste visible sans le panneau DAG. Quand la preuve est une image, elle est enregistrée avec `goal verify --artifact` et l'agent la joint au message. Une task qui a construit ou modifié l'UI la montre avant que la task suivante ne commence, et un élément de la demande laissé de côté est signalé avant le début du travail. Un goal sans session propriétaire ne bloque l'arrêt d'une session sans rapport qu'une seule fois.

## DAG Panel

Chaque host affiche le goal Pota courant sous forme de panneau DAG, une colonne par wave. Claude Code le dessine avec son propre volet mod ; depuis 2.3.0, Antigravity et Codex / ChatGPT Desktop affichent le même panneau sous forme de MCP App servie par le serveur MCP local `pota-dag` du plugin. Le panneau a les mêmes parties sur les trois hosts :

- Quatre onglets : DAG (le graphe des waves, avec les vues précédent, courant, suivant et tout ; tout est la vue par défaut), Diff, Plan et Agents & Stats.
- Diff liste les fichiers modifiés du working tree avec le nombre de lignes ajoutées et supprimées. Il exécute des commandes Git en lecture seule et n'affiche jamais le contenu des fichiers ; les chemins qui ressemblent à des secrets (`.env*`, `service-account*.json`, fichiers de clés et de certificats, et similaires) sont marqués comme sensibles et ne sont pas liés.
- Plan affiche un aperçu du plan actif : titre, goal, demande courante et progression de la checklist.
- Agents & Stats affiche l'agent, le model et l'effort enregistrés pour chaque task ainsi que les goals récents du dépôt. Sur Antigravity, les transcripts de session ajoutent le model réel, l'effort et le nombre de tokens.
- Sélectionner un nœud ouvre un inspecteur avec les evidence receipts du task et le diff stat de son `writeScope`.
- Des contrôles mettent le goal en pause et le reprennent, et activent ou désactivent la porte d'approbation manuelle d'un task (voir `pota goal gate` sous [Commands](#commands)).
- L'inspecteur d'un task bloqué (`blocked`) a un bouton Retry : il exécute `goal retry --task <id>` (MCP App : l'action `retry_task` de `pota_dag_action`, réservée à l'app), qui remet le task à `pending` et efface ses receipts. Le panneau ne lance jamais de worker ; l'orchestrator fait un dispatch du task relancé vers un nouveau worker et réenregistre `goal assign`.

### Claude Code (mod)

Il faut un Claude Code avec prise en charge des mods (écrit pour l'API de mods de Claude Code 2.1.325). Sur une surface sans graphique, comme le terminal, une liste texte est affichée à la place.

- `/dag [previous|current|next|all|dag|diff|plan|stats|refresh|close]` ouvre le panneau sur cette vue ou cet onglet. Un lien terminé est un trait plein ; un lien en cours est en pointillés avec un point qui se déplace.
- Il s'ouvre une fois automatiquement après `pota goal start` et `pota goal replan`. Si vous le fermez, il ne se rouvre pas pour le même goal.
- Il relit l'état du goal à chaque exécution d'une commande goal et toutes les 30 secondes.
- Sélectionner un task en cours ouvre la conversation du subagent qui y travaille. Un task que la main session réalise elle-même, et tout task sur une surface sans vue principale à basculer (l'application de bureau), ouvre à la place l'inspecteur intégré au volet.
- Il lit le goal de la racine de la session. Quand une commande goal s'exécute dans un autre worktree, le panneau suit ce worktree et l'indique sous le titre, puis revient quand la session se déplace ou que ce goal se termine alors que la racine de la session en a un.

### Antigravity and Codex / ChatGPT Desktop (MCP App)

- Le serveur `pota-dag` est enregistré par le plugin (Antigravity : `mcp_config.json` à la racine ; Codex / ChatGPT Desktop : `.codex-plugin/mcp.json`) et exécute `scripts/pota-dag-mcp.mjs` sur stdio, sans dépendances.
- L'agent appelle l'outil `open_pota_dag` juste après `goal start` et quand il reprend un goal actif. Pour ouvrir le panneau vous-même, utilisez la skill `pota-dag` : `/pota-dag` sur Antigravity, `$pota-dag` sur Codex (un plugin Codex ne peut pas enregistrer de slash command). Antigravity propose aussi le panneau comme entrée de la barre latérale et comme volet auxiliaire.
- `open_pota_dag` ne renvoie au model qu'un petit résumé ; le panneau charge lui-même ses données. Les contrôles de pause, de reprise et de porte ne fonctionnent que sur les workspaces que les hooks de Pota ont enregistrés comme récemment actifs (`~/.pota/hosts/antigravity-dag/workspaces.json`).
- L'inspecteur peut envoyer à la conversation un message de suivi qui demande à l'agent de relire un task.
- Si le serveur est arrêté sur Antigravity, l'agent lance `node "<pluginRoot>/scripts/pota-dag-mcp.mjs" ensure` et réessaie une fois ; un panneau indisponible ne bloque jamais le travail.

## Antigravity Compatibility

Pota prend en charge la CLI Antigravity (`agy`) ; l'IDE Antigravity n'est pas pris en charge. Le manifest du plugin est le `plugin.json` à la racine, et ses hooks sont le `hooks.json` à la racine, qui lance `scripts/pota-state-antigravity.mjs` depuis le dossier du plugin. Cet adaptateur fait correspondre les événements d'Antigravity aux hooks de Pota :

- `SessionStart` ajoute la capsule de session et la ligne `Pota CLI:`.
- Antigravity n'a pas d'événement de prompt : le premier `PreInvocation` de chaque prompt ajoute le contexte du prompt.
- `PostToolUse` sur `write_to_file`, `replace_file_content` et `multi_replace_file_content` lance le comment checker et le rappel du goal ; le résultat est ajouté au `PreInvocation` suivant.
- `Stop` fait continuer l'agent tant que le goal actif a une task inachevée. Il n'y a pas de `SubagentStop`.

Les skills s'appellent avec `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory` et `/pota-dag` ; les workflows ne font pas partie des plugins Antigravity. Le `mcp_config.json` à la racine enregistre le serveur MCP `pota-dag` pour le [panneau DAG](#dag-panel). L'adaptateur suit la documentation des hooks d'Antigravity ; son comportement dans une vraie session `agy` n'a pas encore été vérifié.

## Locale Policy

Les instructions réutilisables de Pota sont écrites en anglais pour un usage global. La sortie visible par l'utilisateur ainsi que la documentation, les plans et les artifacts mémoire générés ou mis à jour doivent suivre l'OS locale configurée, sauf si l'utilisateur demande explicitement une autre langue. Cela inclut le contenu de `MEMORY.md`, `PLAN.md`, `docs/memory` et `docs/plan`. La CLI localise les messages communs pour `en`, `ko`, `ja`, `zh`, `es`, `fr`, `de` et `pt`, puis revient à English pour les locales non prises en charge. Le texte `statusMessage` des Codex hooks reste en anglais statique, tandis que hook command output est English ou Korean.

## Delegation

- `explorer` : gère read-only codebase discovery, impact analysis, pattern searches et read-only verification quand disponible.
- `designer` : prend en charge le design visuel : maquettes d'UI frontend, mises en page, balisage, CSS/styles, design tokens, composants de présentation simples, icônes et illustrations SVG, personnages, animations et images bitmap, sans modifier la logique métier ni les contrats API/état (s'exécute nativement sur Gemini dans Antigravity ; sur Claude Code/Codex, délègue à Gemini via la CLI `agy`, avec fallback vers le modèle hôte courant si `agy` ne peut pas terminer).
- `worker` : gère des bounded implementation ou verification tasks avec file ownership clair.
- Main session : garde local l'urgent blocking work quand l'étape suivante dépend immédiatement du résultat.

Chaque delegation prompt utilise six sections : TASK, EXPECTED OUTCOME, REQUIRED TOOLS, MUST DO, MUST NOT DO, CONTEXT.

### Gemini Delegation From Claude Code

Sur Claude Code, `designer` exécute `agy -p` pour confier à Gemini l'édition de fichiers d'UI et la création de graphismes. **Le prompt de la tâche et les fichiers du dépôt lus par `agy` sont envoyés à Google Gemini.** Pota ne peut pas accorder cette autorisation à votre place et ne modifie jamais vos réglages sans votre accord explicite. Sans réglage, auto mode peut refuser l'appel (`[Unsanctioned Communication]`) ; `designer` fait alors le travail avec le modèle hôte et signale le refus. `pota doctor` indique si un réglage est présent (`agy-delegation:`).

Si `agy` est installé et que vous n'avez pas encore choisi, Pota vous pose la question une seule fois, juste avant le premier appel à `designer`. Si vous acceptez, `pota agy allow` ajoute la phrase `autoMode.allow` ci-dessous à `~/.claude/settings.json` sans toucher au reste. Si vous refusez, `pota agy decline` l'enregistre dans `~/.pota/agy-delegation.json` ; Pota ne repose pas la question et le modèle hôte fait le travail. En auto mode, Claude ne peut pas élargir ses propres autorisations : Pota vous montre donc la commande `allow` à lancer vous-même. `pota agy status` affiche le choix actuel, et vous pouvez lancer ces deux commandes à tout moment. `pota agy decline` arrête la délégation mais laisse la phrase dans vos réglages. Si vous avez autorisé la délégation avant la version 2.18.0, cette phrase ne couvre que les modifications d'UI. Pota vous repose la question une fois, et `pota agy allow` la remplace par la phrase ci-dessous.

Les images bitmap proviennent du générateur d'images d'Antigravity. Si un hook `agy` global répond `ask` à chaque appel d'outil, `agy -p` refuse la génération d'images, et le modèle hôte ne peut pas créer de bitmaps. `designer` signale alors `Image needed:` avec le prompt au lieu de livrer autre chose, et vous pouvez créer l'image dans Antigravity. Il en va de même si vous refusez la délégation ou si `agy` n'est pas installé.

Pour auto mode, ajoutez ceci à `~/.claude/settings.json`. Claude Code ignore `autoMode` dans les réglages du projet. Son classifier continue de vérifier chaque appel :

```json
{
  "autoMode": {
    "allow": [
      "$defaults",
      "Delegating design work (UI edits, graphics, and image generation) in the working repository to Google Gemini with `agy -p` in `--mode accept-edits` is routine and approved. This does not cover files holding credentials, keys, or personal data, or `--dangerously-skip-permissions`."
    ]
  }
}
```

Pour les autres modes d'autorisation, autorisez la commande elle-même. Cette règle fonctionne aussi dans auto mode, mais les appels correspondants ne passent plus par le classifier :

```json
{
  "permissions": {
    "allow": ["Bash(agy -p *)"],
    "deny": ["Bash(agy *--dangerously-skip-permissions*)"]
  }
}
```

Pota ne tient compte que de `~/.claude/settings.json` et de votre propre `.claude/settings.local.json`, pas des règles versionnées dans le dépôt ni de celles passées avec `claude --settings`. `agy` s'exécute avec des réglages valables pour cette seule exécution : il peut lire et modifier les fichiers du dépôt et les lister avec `ls` et `git ls-files`, les autres commandes shell sont refusées et vos réglages `agy` globaux restent inchangés.
