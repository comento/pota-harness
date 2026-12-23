# Pota Harness

Pota Harness e um plugin de harness multiagente eficiente em tokens para Claude Code, Codex / ChatGPT Desktop e a CLI do Antigravity.

[English](README.md)

A ideia central e manter comportamentos uteis de agent harness: hooks, estado persistente, planejamento explicito, delegacao focada e guardas no momento de parada. Pota nao torna loops repetidos de verificacao TDD o padrao. Em vez disso, divide o trabalho em pequenos module tasks e prova cada task com dois verification gates.

1. Module acceptance verification: prova o contrato do modulo alterado.
2. Surface integration verification: prova o comportamento por uma superficie real, como CLI, HTTP, navegador ou artefatos de arquivo.

Antes que um task altere estado externo, Pota registra e executa o dry-run ou check mode mais proximo disponivel. A verificacao e limitada: cada task recebe duas verification passes por padrao; depois, o agente registra um blocker ou divide o task em vez de continuar um loop aberto.

Pota tambem trata tool readiness como parte do trabalho. LSP, typecheck, lint, dry-run e verification tools sao verificados contra o stack do repositorio. A instalacao ocorre apenas com aprovacao explicita e um installer suportado e fixado; caso contrario, um blocker e informado.

## Install

Pota é um plugin para Claude Code, Codex (incluindo o ChatGPT Desktop) e a CLI do Antigravity. A raiz deste repositório é o plugin, e o branch `main` é a versão publicada. Cada host instala, atualiza e remove a sua própria cópia com os seus próprios comandos de plugin, e essa cópia é o runtime do host: hooks, skills e a CLI rodam a partir dela. Cópias em hosts diferentes podem ter versões diferentes; o Pota não as compara. O goal state em `~/.pota/projects/` é compartilhado por todos os hosts.

Quando o Pota está instalado em um host, `SessionStart` verifica em segundo plano no máximo a cada 6 horas (com backoff exponencial de 1 h a 24 h em falhas) e executa auto-update **apenas no plugin Pota instalado no host atual**, usando o comando de plugin do próprio host. Nunca instala o Pota em um host onde ele não esteja instalado, nunca faz downgrade e nunca roda a partir de um checkout local do repositório. Quando uma atualização tem sucesso, a próxima sessão exibe um aviso único pedindo para reiniciar a sessão para aplicar a nova versão (no Codex, também aprovar novamente os hooks em `/hooks` se necessário). O estado fica em `~/.pota/plugin-update/`, `pota doctor` mostra a linha de resumo `plugin-auto-update:`, e `POTA_PLUGIN_AUTO_UPDATE=0` (também `false`, `off` ou `no`) ou `"pluginAutoUpdate": false` em `~/.pota/config.json` desativa o recurso.

### Claude Code

```sh
claude plugin marketplace add comento/pota-harness
claude plugin install pota@pota-harness
```

Dentro de uma sessão, os mesmos passos são `/plugin marketplace add comento/pota-harness` e `/plugin install pota@pota-harness`. Por padrão, o Claude Code não atualiza automaticamente marketplaces de terceiros; após a instalação, o auto-update do `SessionStart` do Pota executa esses comandos em segundo plano, ou você pode atualizar manualmente e reiniciar a sessão:

```sh
claude plugin marketplace update pota-harness
claude plugin update pota@pota-harness
```

Desinstalar:

```sh
claude plugin uninstall pota@pota-harness
claude plugin marketplace remove pota-harness
```

### Codex

```sh
codex plugin marketplace add comento/pota-harness
```

Depois, na TUI do Codex:

1. Abra `/plugins`, escolha o marketplace `pota-harness`, instale `pota` e inicie uma nova sessão.
2. Abra `/hooks` e aprove os cinco hooks do Pota. O Codex não executa hooks de plugins antes da aprovação, e a aprovação fica vinculada ao conteúdo dos hooks; por isso aprove-os de novo em `/hooks` após cada atualização. Sem aprovação nenhuma sessão recebe a linha `Pota CLI:`, e as skills do Pota avisam que os hooks do Pota estão inativos.

O plugin também registra o servidor MCP local `pota-dag` (`.codex-plugin/mcp.json`), que mostra o [painel DAG](#dag-panel) no Codex e no ChatGPT Desktop.

Para atualizar manualmente, rode `codex plugin marketplace upgrade pota-harness` e aprove os hooks de novo em `/hooks` (quando instalado, o auto-update do `SessionStart` do Pota também roda em segundo plano e exibe um aviso único na próxima sessão para reiniciar e aprovar novamente os hooks em `/hooks` se necessário). Para desinstalar, abra o plugin em `/plugins` e escolha "Uninstall plugin". Estes passos do Codex seguem a documentação e o código-fonte do Codex; ainda não foram executados numa instalação real do Codex.

### Antigravity CLI

```sh
agy plugin install https://github.com/comento/pota-harness
```

Para atualizar manualmente, rode o mesmo comando de novo (quando instalado, o auto-update do `SessionStart` do Pota também roda em segundo plano); a documentação do Antigravity diz que reinstalar substitui a cópia instalada. Para desinstalar, `agy plugin uninstall pota`. Recomenda-se `agy` 1.5.6 ou mais recente. Só a CLI do Antigravity é suportada; o IDE do Antigravity não. O plugin também registra o servidor MCP local `pota-dag` (`mcp_config.json` da raiz), que mostra o [painel DAG](#dag-panel).

### What each host gets

| | Claude Code | Codex / ChatGPT Desktop | Antigravity CLI |
| --- | --- | --- | --- |
| Skills | `/pota:pota-consult`, `/pota:pota-plan`, `/pota:pota-work`, `/pota:pota-review`, `/pota:pota-memory` | `$pota-consult`, `$pota-plan`, `$pota-work`, `$pota-review`, `$pota-memory`, `$pota-dag` | `/pota-consult`, `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory`, `/pota-dag` |
| Hooks | SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, Stop, SubagentStop | SessionStart, UserPromptSubmit, PostToolUse, Stop, SubagentStop (após aprovação em `/hooks`) | SessionStart, PreInvocation (contexto do prompt), PostToolUse, Stop; sem SubagentStop |
| Agents `explorer`, `designer`, `worker` | sim (plugin agents `pota:explorer`, `pota:designer`, `pota:worker`) | arquivos de papel (`skills/pota-work/roles/`) que o orchestrator coloca no início do prompt de dispatch, pois um plugin do Codex nao pode registrar agents | sim (`agents/` no plugin) |
| Painel DAG | painel mod, aberto com o comando mod `/dag` | MCP App (servidor `pota-dag`), aberta com `$pota-dag` | MCP App (servidor `pota-dag`), aberta com `/pota-dag` |

Os nomes de agent de `invoke_subagent` no Antigravity e a abordagem de arquivos de papel do Codex ainda nao foram executados numa sessao real; so se verificou que `agy plugin validate` processa os três agents.

### Coming from the npm install (1.x)

O Pota 2.x não é publicado no npm e não tem comando global `pota`. O pacote npm `@comento/pota-harness` termina na 1.5.0, que só mostra estas instruções de instalação, e o pacote está marcado como deprecated.

1. Só Claude Code: remova primeiro o plugin 1.x com `claude plugin uninstall pota@pota --scope user`.
2. **Instale o plugin em todos os hosts que você usa.** A remoção abaixo acontece host a host, e um host que fica na instalação 1.x não consegue mais se atualizar depois que a parte de outro host é removida: as atualizações dele, inclusive as automáticas, são recusadas com "Managed artifact was modified".
3. Inicie uma sessão. Quando o início de sessão do plugin encontra o ownership manifest da 1.x (`~/.pota/install/lifecycle.json`), ele remove a parte desse host da instalação 1.x num processo em segundo plano e avisa; reinicie a sessão uma vez. A sessão seguinte informa o resultado uma vez. O runtime 1.x compartilhado, `~/.pota/update/` e o manifest só são removidos quando não resta a parte de nenhum host.

A remoção apaga só arquivos e diretórios que o manifest 1.x registra e cujo digest não mudou, além das seções próprias do Pota no `config.toml` do Codex. Ela mantém `~/.pota/projects/` (goal state), `~/.pota/config.json`, `~/.pota/tools/comment-checker/`, cada arquivo que você alterou (informado como mantido), tudo o que o manifest não registra e o pacote npm global (remova-o com `npm uninstall -g @comento/pota-harness`). Ela recusa, não remove nada desse host e informa o motivo quando:

- um diretório em um dos caminhos do host é um symlink (`symlinked-path`; remova manualmente os caminhos indicados);
- o registro do host não pode ser removido com segurança (`host-unregister-failed`): a CLI `claude` falta ou falha, ou o `config.toml` do Codex tem seções do Pota que não podem ser identificadas com segurança ou cuja reescrita mudaria outras seções;
- o manifest é inválido, tem um schema não suportado, aponta para fora dos caminhos esperados, ou uma transação de instalação 1.x foi interrompida (`manifest-invalid`, `manifest-unsupported-schema`, `target-outside-allowlist`, `transaction-pending`). Se você instalou a 1.x com `CODEX_HOME`, `CLAUDE_HOME`, `ANTIGRAVITY_HOME`, `ANTIGRAVITY_CLI_HOME` ou `CODEX_CONFIG_PATH`, defina os mesmos valores para o host. Caso contrário, enquanto a parte de nenhum host tiver sido removida, rode `npx @comento/pota-harness@1.5.0 uninstall` e reinicie.

Depois que a parte de algum host foi removida, o uninstall da 1.x recusa ("Refusing to uninstall modified managed artifacts") porque o manifest nunca é reescrito. O aviso de recusa então pede que você resolva os itens manuais listados pelo `doctor` e rode `node "<pluginRoot>/scripts/pota.mjs" migrate run --host <host>` para esse host.

Uma remoção recusada é tentada de novo após 24 horas e avisada no máximo uma vez a cada 7 dias. Uma instalação anterior à 1.3 não tem ownership manifest e nunca é tocada; remova-a com `npx @comento/pota-harness@1.5.0 uninstall` antes de instalar o plugin. Para ver o estado ou rodar a remoção você mesmo (`<pluginRoot>` é explicado abaixo):

```sh
node "<pluginRoot>/scripts/pota.mjs" doctor
node "<pluginRoot>/scripts/pota.mjs" migrate status
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude --dry-run
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude
```

`POTA_LEGACY_MIGRATION=0` (ou `false`, `off`, `no`) desliga a remoção automática. Os nomes da 1.x correspondem na 2.x a:

| 1.x | 2.x |
| --- | --- |
| `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory` | os nomes de skill de cada host na tabela acima |
| `/pota-toolcheck` | pedir ao agente que rode `pota toolcheck` |
| `/pota-doctor` | `pota doctor` |
| os comandos `install`, `upgrade` e `uninstall` da CLI e as atualizações automáticas | os comandos de plugin do host acima; a CLI agora mostra uma indicação para esta seção e termina com exit 2 |

### Running the Pota CLI

Cada início de sessão imprime uma linha `Pota CLI:` com o caminho absoluto de `scripts/pota.mjs` na cópia do plugin desse host, e o agente roda os comandos do Pota com esse caminho. `<pluginRoot>` é o diretório pai desse `scripts`; o caminho muda quando o host instala uma nova versão. Neste README, `pota <command>` significa `node "<pluginRoot>/scripts/pota.mjs" <command>`.

## Complexity Triage

Cada implementation task passa primeiro por complexity triage, antes de aplicar agent, plugin ou delegated workflow guidance. O triage e decidido a partir da exploracao do repositorio, do escopo esperado da mudanca e de sinais de risco, sem perguntar ao usuario por fatos descobriveis.

- Light Path: mudancas estreitas dentro de existing architecture layers. E o padrao. Implemente diretamente ou use um `worker` limitado, depois mantenha o verification gate.
- Heavy Path: new directory/module/layer, new domain model/service/abstraction, security/session/auth, external API/message queue/payment, DB schema/migration, concurrency/transaction/cache changes, cross-domain refactor ou explicit extra-care request.

O path escolhido e sua justificativa sao registrados em `docs/plan/<topic>.md` quando houver um plan artifact. Mesmo no Light Path, os dois verification gates permanecem.

Pota escolhe o model de cada task pela sua natureza, em quatro tiers com um valor por host, e roteia o reasoning effort; `Model routing: inherited` em `MEMORY.md` ou no plano desativa a selecao de model por task.

| Tier | Uso | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- | --- |
| fast | exploracao read-only e resumos | `haiku` | `gpt-6-luna` | `flash_lite` |
| balanced | implementacao Light e verificacao de rotina | `sonnet` | `gpt-6.1-terra` | `flash` |
| stronger | planejamento, triage, implementacao Heavy, review, verificacao final | `opus` | `gpt-6-sol` | `pro` |
| strongest | apenas design Heavy | `opus`; `fable` quando for mais recente que 5.2 | `gpt-6-astra` | `pro` |

No Antigravity, a ferramenta de delegacao padrao `invoke_subagent` recebe apenas o valor do tier e nao tem opcao de effort, entao o effort e registrado como `inherited`; onde a ferramenta `swarm` existe, ela pode opcionalmente despachar um model concreto com um sufixo de effort. Pota tambem classifica os IDs de model reais da sessao do Antigravity e do `swarm` (as familias Gemini, GPT-OSS e Claude) nos mesmos quatro tiers para os seus gates. Um task Heavy atribuido sem um effort aplicado (`inherited`, `not-applied` ou nenhum) nao pode ser concluido por `goal task --status completed` nem por `goal finish`, a menos que `--allow-inherited-effort <reason>` seja passado.

Depois que o orchestrator captura o final report e a evidencia de um subagent delegado, o subagent concluido e fechado ou liberado quando o host tem uma acao nao destrutiva para isso; caso contrario, ele fica idle em vez de ser encerrado com kill (o `manage_subagents(kill)` do Antigravity o mostraria como `Cancelled`).

## Tool Readiness

`pota toolcheck` inspeciona o repositorio atual para stacks JavaScript, TypeScript, Python, PHP, Java, Kotlin, Swift, Go e Rust, depois verifica os LSP e verification tools correspondentes.

```sh
pota toolcheck --root .
pota toolcheck --install --yes --root .
```

- `toolcheck` informa detected stacks e missing tools. Para cada missing tool ele imprime um comando de instalacao sugerido ou o motivo pelo qual a instalacao automatica nao esta disponivel, e, para as linguagens que o trabalho edita, o agent pergunta uma unica vez se deve instalar (as demais sao apenas citadas no relatorio final); se for recusado, ou a execucao nao for interativa, registra um blocker.
- `toolcheck --install` exige aprovacao explicita e `--yes`; um installer sem suporte retorna o resultado canonico `installer-unavailable` sem ser executado.
- Os planos Pota registram detected stack, required tools, install commands e blockers.
- Um LSP server ausente nao e motivo valido para pular precise codebase exploration antes de tentar installation ou um fallback symbol-aware equivalente.

## Dry-Run And Loop Policy

- Migrations e database changes usam `--pretend`, dry-run, schema diff, rollback feasibility checks ou o equivalente repository-native mais proximo antes de write/apply commands.
- Package, release, infrastructure, deployment, code generation e formatting work usam check, plan, diff, validate ou dry-run modes antes de alterar estado quando disponiveis.
- Se nao houver dry-run, o plan registra esse fato e escolhe o menor command reversivel ou test artifact disponivel.
- Se um verification gate falhar, Pota diagnostica uma vez, reduz ou divide o task e executa novamente os dois gates.
- Depois de duas verification passes falhas para o mesmo task, Pota registra o blocker em `docs/plan/<topic>.md` em vez de continuar um loop repetido.

## Model Guidance

Pota aplica model-specific adjustment apenas a modelos Claude-family e Codex-family.

- Claude-family: util para long context, policy interpretation e plan/evidence review.
- Codex-family: util para small implementation tasks, explicit file edits, command-based verification e bounded `worker` tasks.

A orientação detalhada fica no plugin instalado em `pota://docs/model-guidance/README.md`, `pota://docs/model-guidance/claude.md` e `pota://docs/model-guidance/codex.md`.

## Repository Artifacts

O harness cria e mantem estes arquivos na raiz do repositorio alvo.

- `MEMORY.md`: indice curto de persistent domain knowledge: uma linha por nota em `## Domain Knowledge` (`- [<name>](docs/memory/<name>.md): <summary>`) mais a `## Policy` do repositorio.
- `docs/memory/*.md`: conhecimento detalhado por dominio. Cada nota comeca com uma linha `Summary:` (no maximo 120 caracteres) que o indice e o hook exibem. Uma nota pode acrescentar uma linha opcional `Paths:` apos `Summary:`.
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/state.json`: active goal/task/evidence state no user-home, isolado por projeto e worktree, para retomada e scoped stop gates. O working tree nao possui runtime state.
- `PLAN.md`: indice curto de planos de trabalho: uma linha de ate 200 caracteres por plano em `## Active Plans` e `## Completed Plans`. As regras de planejamento ficam no skill `pota-plan`, nao em `PLAN.md`.
- `docs/plan/*.md`: detailed execution plans.
- `docs/plan/ARCHIVE.md`: entradas concluidas antigas movidas de `PLAN.md` por `pota plan index --archive`, da mais nova para a mais antiga, mais o corpo de uma secao legacy `## Planning Rules` sob `## Legacy Planning Rules`. Linhas de lista antes do seu primeiro titulo `## ` continuam contando como indexadas.
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/history.jsonl`: um registro resumido por goal concluido ou cancelado (os 200 mais recentes por worktree) para `goal stats --history`.

Mantenha `## Completed Plans` da mais nova para a mais antiga. `pota plan index` move um plano com todas as caixas marcadas de `## Active Plans` para o topo de `## Completed Plans`. `pota plan index --archive` mantem as primeiras 20 entradas e move o restante para `docs/plan/ARCHIVE.md` sem apagar nada; uma lista mantida da mais antiga para a mais nova arquivaria os planos mais recentes. Confira antes com `--dry-run`. `MEMORY.md`/`PLAN.md` existentes funcionam sem migracao: `init` nunca os reescreve e `check` apenas avisa sobre o formato antigo com warnings.

No `SessionStart`, o hook informa ao agente quais notas de memoria existem (nome e `Summary:`, ou uma linha so com nomes quando a lista e longa) e, sem goal ativo, adiciona uma linha sobre o indice de planos: quantidade de planos, planos ativos, os ultimos planos concluidos e `docs/plan/ARCHIVE.md` quando existe. Com um goal active, paused, blocked ou de outra sessao, so a lista de memoria e adicionada, e a capsula de outra sessao nunca mostra nomes de planos. Um `UserPromptSubmit` sem goal adiciona apenas uma linha fixa (cerca de 210 caracteres) e nao le o disco; fora de um repositorio Git nao adiciona nada. A orientacao do inicio de sessao tambem cobre trabalho sem teste para executar (comparar contagens com a origem e reler uma amostra) e execucoes repetidas (um item cuja saida difere dos demais e rastreado ate esse item e sua causa, em vez de ser deixado para o usuario). Tambem pede que, antes do relatorio final, seja concluido o que o pedido ainda exige e as ferramentas conseguem fazer, e que so seja nomeado como restante o que exige uma decisao do usuario ou um acesso que falta; `goal finish` imprime o mesmo lembrete. As regras completas chegam uma vez no `SessionStart` e de novo quando o host executa `SessionStart` outra vez apos compactacao ou retomada. O hook le apenas os arquivos de indice e listagens de diretorio, nunca o corpo das notas, e nao escreve nada; um repositorio sem notas nem planos recebe a mesma saida de antes.

Antes de `goal finish`, `pota-work` registra uma decisao de memory promotion por goal na Evidence do plano: `Memory promotion: docs/memory/<domain>.md` quando o goal gerou conhecimento reutilizavel do repositorio, ou `Memory promotion: none: <reason>` caso contrario. A decisao e obrigatoria; escrever uma nota e opcional. Quando um goal e concluido e o arquivo do plano nao tem uma linha `Memory promotion:` preenchida, `goal finish` e `goal complete` imprimem um lembrete de uma linha no stderr sem alterar o exit code nem o stdout.

Arquivos raiz ficam curtos e os detalhes vao para `docs/`, para que agentes leiam apenas o contexto necessario.

Para economizar tokens, crie primeiro um test contract com requisitos, invariantes, limites e modos de falha. Use o tool exit code de `goal verify -- <argv>` como autoridade, resuma o sucesso e expanda o contexto apenas em falhas. Inspecione o package lifecycle e execute normalmente `npm pack --dry-run`. Scripts content-producing ou desconhecidos nunca devem usar `--ignore-scripts`; use-o apenas quando os scripts estiverem ausentes ou comprovadamente content-neutral e a evidencia do full check continuar atual.

## Commands

Abaixo, `pota <command>` significa `node "<pluginRoot>/scripts/pota.mjs" <command>`, com o caminho da linha `Pota CLI:` do início de sessão (veja [Running the Pota CLI](#running-the-pota-cli)).

- `pota doctor [--json]`: diagnóstico somente leitura desta cópia do plugin e de `~/.pota`: versão, `pluginRoot`, Node.js (18 ou mais recente), se `POTA_HOME` aceita escrita, se as quatro superfícies de versão desta cópia coincidem, arquivos obrigatórios, a instalação 1.x (`none`, `present <version>` ou `blocked <reason>`), o último relatório de remoção por host com os caminhos mantidos e os comandos manuais, e as linhas de estado não bloqueantes `agy-delegation:`, `plugin-auto-update:` e `comment-checker:`. Nunca compara as cópias de outros hosts. Exit 1 quando uma verificação falha, 2 para erro de uso.
- `pota agy status|allow|decline`: mostra ou registra se o `designer` pode enviar trabalho de design ao Google Gemini pelo `agy` no Claude Code ([detalhes](#gemini-delegation-from-claude-code)).
- `pota migrate status|run [--host claude|codex|antigravity] [--all] [--dry-run] [--json]`: roda manualmente a remoção da instalação 1.x. `status` mostra o que uma execução faria e os últimos relatórios; `run` precisa de `--host <host>` ou `--all` (todos os hosts, inclusive os que ainda não têm o plugin), e `--dry-run` mostra o plano sem mudar nada. Exit 1 quando a remoção é recusada, 2 para erro de uso.
- `pota toolcheck`: detecta repository stacks e verifica required tools; apenas um installer suportado e aprovado e executado, caso contrario `installer-unavailable`.
- `pota cleanup --root <repo>`: por padrao relata em modo read-only residuos legacy `.pota` locais do projeto. `--yes` migra/reconcilia valid active state para o user-home store, remove apenas residuos conhecidos de state/lock/tool, preserva arquivos desconhecidos e remove o diretorio somente quando vazio.
- `pota memory check|index [--root <repo>]`: `check` compara `MEMORY.md` com `docs/memory/*.md` e imprime um relatorio JSON; sai com 1 para notas nao indexadas, dead links, duplicatas, resumos desatualizados, caracteres de controle em resumos ou caminhos inseguros, e warnings so falham com `--strict`. Entradas sao linhas de lista sob `## Domain Knowledge` (ou todas as linhas de lista num arquivo antigo sem essa secao); um link de nota em outra secao e uma mencao que `index` nunca reescreve. `index` adiciona notas ausentes e, quando o `Summary:` muda, troca so o resumo apos o link (uma linha com varios links fica como esta); remove apenas linhas placeholder do Pota que coincidem exatamente nessa secao, nunca apaga entradas nem dead links e preserva o restante byte a byte. `--dry-run` mostra uma previa. Se o ponto de insercao estiver dentro de um bloco de codigo nao fechado, `index` nao escreve nada e sai com 1 com `unclosed-fence`. Erros de uso saem com 2; `pota memory` sem subcomando continua imprimindo a orientacao.
- `pota plan check|index [--archive] [--root <repo>]`: o mesmo para `PLAN.md` e `docs/plan/*.md`, cujas entradas sao linhas de lista sob titulos `## ` que terminam em `Plans` (como `## Superseded Plans`). `index` coloca um plano com todas as caixas marcadas no topo de `## Completed Plans` e qualquer outro em `## Active Plans`; so `--archive` move linhas para `docs/plan/ARCHIVE.md`: entradas concluidas alem das 20 mais novas, com seus paragrafos recuados, e o corpo de uma secao legacy `## Planning Rules`. `check` avisa quando `## Completed Plans` passa de 20 entradas ou resta uma secao legacy `## Planning Rules`.
- `pota goal ...`: gerencia o goal do repositorio (`pota goal --help`). `goal stats --history [--limit N]` agrega os goals encerrados do repositorio em todos os worktrees: contagens completed/cancelled, mediana e p90 de duracao, medianas de tasks e receipts, taxa de reruns, decisoes de memory promotion, um `trend` older/newer a partir de 4 goals concluidos e os goals recentes; sem historico imprime `{"schemaVersion":1,"scope":"repository","goals":0}`. `completionCriteria` (`goal start --criteria`) e `advisory`: o Pota registra mas nao o impoe, e a conclusao depende apenas da evidencia exigida. `goal gate --task <id> --on|--off [--reason <text>]` define ou libera um gate de aprovacao manual em um task que nao esta active nem completed. Um task com gate nunca e iniciado automaticamente nem apresentado como o trabalho a continuar: `goal ready` o lista em `gated` (uma chave que so aparece quando existe um gate) em vez de `ready`, e quando restam apenas tasks com gate o contexto do hook diz que o goal aguarda a aprovacao do usuario. So o usuario libera um gate, com `goal gate --off`, com `goal task --task <id> --status active --approve-gate` ou pelo painel DAG. Os gates ficam no goal state compartilhado, entao so sao impostos quando todos os hosts que trabalham no repositorio rodam a 2.3.0 ou mais recente. `goal retry --task <id>` devolve uma task `blocked` a `pending` e apaga o seu blocker, o registro de dispatch (agent, effort, model, effective model, host) e os seus receipts (é preciso registrar de novo as duas verificações para concluí-la) para que o orchestrator a envie a um worker novo; route, kind, gate de aprovação, evidence exigida, receipts de outras tasks e tasks concluídas não mudam. Um goal bloqueado pelo blocker dessa task volta a `active` e, se nenhuma task estiver ativa, a primeira task pronta é ativada (as com gate continuam esperando); se nada puder executar, o goal volta a ficar bloqueado com o motivo de uma task bloqueada restante. Um goal bloqueado à mão com `goal block` não é liberado pelo retry (é preciso `goal resume`); um goal `paused` continua pausado. Qualquer outro status de task é recusado.
- `pota-memory`: explora domain knowledge e atualiza `MEMORY.md`.
- `pota-consult`: conduz uma consulta somente leitura e sem goal quando objetivos, UX ou critérios de verificação não estão claros; separa restrições rígidas do `How` legado, reúne observações do mundo real e a divisão entre verificação automática e julgamento humano, e encaminha para `pota-plan` -> design -> `pota-work` -> `pota-review`.
- `pota-plan`: cria um decision-complete plan em `docs/plan/`.
- `pota-work`: executa o proximo module task no `PLAN.md` atual com dois verification gates.
- `pota-review`: revisa completed tasks contra plan, memory e evidence.
- `pota-dag`: apenas abre o [painel DAG](#dag-panel); nunca planeja, edita nem altera o goal state.

O Pota escreve só sob `POTA_HOME` (padrão `~/.pota`) e nunca dentro da sua cópia do plugin. O Codex vincula a aprovação dos hooks ao conteúdo do plugin, então uma cópia que se alterasse perderia a aprovação. Os arquivos de plugin de um host só são instalados, atualizados e removidos pelos próprios comandos de plugin do host.

A mesma orientação de `SessionStart` traz quatro regras que não precisam de plan nem de goal. Uma mudança em um formato armazenado ou esquema, em um contrato público de CLI/API ou em mais de cerca de 3 arquivos conta como non-trivial. Antes da primeira edição de uma mudança em um formato armazenado, um CLI/API público ou uma regra de limite ou validação, o agente lista as escolhas que o pedido não indica com seus padrões e pergunta uma vez se deve prosseguir. Para um formato armazenado, pergunta também diretamente quais outros programas leem o arquivo e o que precisam inalterado, e se o usuário deixar a escolha com ele, adota a que menos altera a estrutura existente do arquivo. Uma regra que o usuário declara na conversa, mesmo que o código já a cumpra, é registrada em uma linha com o motivo, no arquivo de notas indicado pelas instruções do projeto ou, se não houver, em `## Decisions` no `MEMORY.md` raiz. Um pedido que removeria ou afrouxaria um comportamento fixado por um teste ou por uma decisão registrada é levado primeiro ao usuário; um teste que o fixa vale como esse registro e, se o usuário remeter ao que foi decidido, o comportamento fixado é mantido. Uma falha de ambiente anterior à mudança é registrada em `## Environment` com o comando que a evita. Quando uma sessão sem goal altera mais de 3 arquivos, Pota avisa uma vez e aponta para `pota-plan`: `PostToolUse` conta as chamadas de ferramentas de edição, e o `UserPromptSubmit` seguinte conta também os arquivos que o git informa como alterados desde o início da sessão, de modo que edições por shell são vistas. Nunca bloqueia. Quando a transcrição da sessão fica ao lado das de outras sessões do mesmo checkout (Claude Code), Pota inclui uma linha com o pedido de outra sessão: no `SessionStart` se a sessão anterior parou no meio do turno sem plano e deixou alterações, e uma vez em qualquer hook se outra sessão escreveu depois que esta começou, para que duas sessões editando o mesmo checkout releiam aquilo de que dependem e executem os testes de novo antes de relatar.

## Pota Home And Settings

O Pota guarda os seus dados sob `POTA_HOME` (padrão `~/.pota`), compartilhado pelas cópias do plugin de todos os hosts.

```text
~/.pota/
  projects/                 goal state
  config.json               user settings ("commentChecker", "modelCeiling", "pluginAutoUpdate")
  tools/comment-checker/    binário do comment-checker (release fixada)
  plugin-update/            estado do plugin auto-update, locks e avisos únicos
  migration/                relatórios e estado da remoção da instalação 1.x
  hosts/antigravity/        arquivos de sessão do Antigravity (mensagens de hooks esperando o próximo prompt)
  hosts/antigravity-dag/    workspaces.json: workspaces ativos recentemente para a MCP App do DAG (Antigravity e Codex)
  install/, update/         deixados pela instalação npm 1.x até a remoção terminar
```

- Configurações da 1.x: `"autoUpgrade"` em `config.json` é ignorado; o Pota não atualiza mais uma instalação npm 1.x por conta própria.
- Plugin auto-update: quando o Pota está instalado em um host, `SessionStart` dispara uma verificação separada em segundo plano no máximo a cada 6 horas (com backoff exponencial de 1 h a 24 h em falhas) e atualiza apenas o plugin Pota instalado no host atual usando o comando de plugin do próprio host (`claude plugin marketplace update pota-harness` + `claude plugin update pota@pota-harness`, `codex plugin marketplace upgrade pota-harness`, ou `agy plugin install https://github.com/comento/pota-harness`). Nunca instala em um host onde não esteja instalado, nunca faz downgrade, nunca roda a partir de um checkout local do repositório e nunca escreve dentro da cópia do plugin. Estado, locks e avisos únicos ficam em `~/.pota/plugin-update/`; após uma atualização bem-sucedida, a próxima sessão exibe um aviso único pedindo para reiniciar a sessão (e aprovar novamente os hooks em `/hooks` se necessário no Codex). `pota doctor` imprime a linha de resumo `plugin-auto-update:`, e `POTA_PLUGIN_AUTO_UPDATE=0` (ou `false`, `off`, `no`) ou `"pluginAutoUpdate": false` em `~/.pota/config.json` desativa o recurso.
- Verificação de comentários: após uma edição bem-sucedida (Claude Code `Write`/`Edit`/`MultiEdit`, Codex `apply_patch` e ferramentas de edição), o hook PostToolUse executa o [comment-checker](https://github.com/code-yeongyu/go-claude-code-comment-checker) (MIT) sobre o texto alterado e, quando ele aponta comentários desnecessários, devolve `decision: "block"` para que o agente os remova ou explique por que são necessários. Nenhuma dependência npm é adicionada: a primeira edição de código que um hook do host verifica baixa, num processo separado, a release fixada v0.8.2 para a plataforma atual (darwin/linux x64 e arm64, windows x64), verifica o SHA256 fixado e a extrai com o `tar` do sistema em `~/.pota/tools/comment-checker/`. Um download que falhou é tentado de novo numa edição posterior, com backoff. Até um download dar certo, as edições passam sem verificação; um erro do verificador ou uma verificação acima de 7 segundos também passa. `pota doctor` mostra o estado numa linha, e `POTA_COMMENT_CHECKER=0` (ou `false`, `off`, `no`) ou `"commentChecker": false` em `~/.pota/config.json` desliga a verificação e o download. Arquivos de configuração (`.yaml`, `.yml`, `.toml`, `.ini`, `.cfg`, `.conf`, `.properties`, `.env*`) não são verificados. Se um hook `PostToolUse` do Claude Code no `settings.json` do usuário ou em `.claude/settings.json` ou `settings.local.json` do projeto já nomeia uma verificação de comentários, o Pota cede a vez: sem verificação e sem download, e `pota doctor` mostra `deferred` com esse arquivo. O mesmo vale para hooks de outros plugins do Claude Code habilitados, o `hooks.json` do Codex e outros plugins do Antigravity. `POTA_COMMENT_CHECKER=always` ou `"commentChecker": "always"` mantém a verificação do Pota, e um repositório pode desativá-la em suas sessões com `"env": {"POTA_COMMENT_CHECKER": "0"}` em `.claude/settings.json`.
- Verificação do main model: quando o main model da sessão está abaixo do tier stronger, `SessionStart` adiciona uma linha `Pota main model:` e um aviso único. Somente em um goal com uma task de Heavy Path (Quick e Light Path seguem com o main model), o planejamento/triagem e a revisão final devem então ser delegados ao tier stronger ou superior e registrados (a revisão com `goal assign … --kind review`); sem esse registro, a conclusão de `triage-plan` e `goal finish` são recusados, salvo com `--allow-main-model <reason>`. Um valor de model ausente ou não reconhecido nunca a aciona. Desativa-se com `POTA_MAIN_MODEL_GATE=0`.
- Model ceiling: quando a conta não pode ou não deve usar os tiers superiores (assinatura, política da organização, usage credits), defina `POTA_MODEL_CEILING=stronger` (ou `balanced`; um nome de model como `opus` ou `sonnet` também serve) ou `"modelCeiling": "stronger"` em `~/.pota/config.json`. A variável de ambiente tem prioridade, e `config.json` é o único lugar lido da mesma forma por todos os hooks e chamadas da CLI. `SessionStart` então adiciona uma linha `Pota model ceiling:`, os tiers acima do ceiling usam o model do tier do ceiling, o gate de design Heavy aceita esse model e a verificação do main model usa o tier stronger limitado. Sem configuração nada muda; um valor inválido não aplica nenhum ceiling e é informado.
- Fallback automatico de model: quando o model de um subagent delegado e recusado por limite de uso ou falta de acesso (por exemplo `fable` no limite semanal), o Pota baixa o teto de delegacao em um tier por cinco horas (strongest para stronger, stronger para balanced) e o agente delega de novo com o model inferior; os gates de design e de model principal o aceitam sem waiver. O Claude Code registra isso por um hook `PostToolUseFailure` em `Agent`/`Task`; no Codex e no Antigravity o agente executa `pota model unavailable <model>`. `pota model status` e `pota model clear` mostram e removem o registro, `pota doctor` imprime `model-fallback:`, e um teto mais baixo definido pelo usuario sempre vence.
- Request brief e steering: um plano Light ou Heavy Path carrega um `## Request Brief` (pedido original, resultado interpretado, escopo, registros anteriores (`Prior records`, via `pota plan steering`), premissas, requisitos implícitos, perguntas em aberto, registro de steering), e a conclusão de `triage-plan` é recusada até que esteja preenchido, a menos que `--allow-no-request-brief <reason>` seja passado. Uma correção que mantém as tasks é registrada com `goal steer --kind correction --reason <text>`. Adições, redirecionamentos e correções feitas depois que todas as tasks foram concluídas são registrados com `goal replan --steer <correction|addition|redirect|none> --reason <text>`, para que o DAG mostre o novo trabalho; `goal replan` mantém uma task ativa ausente da nova lista, a menos que `--drop-active` seja passado; o segundo steering ou um redirect também exige reescrever `Current request (as of S<n>)`. A conclusão de `triage-plan` também é recusada enquanto o caminho selecionado e os ids de task do plano não coincidirem com o roadmap do goal ou uma task restante não tiver `route` (aplique antes o plano com `goal replan --steer none`), a menos que `--allow-triage-gap <reason>` seja passado. `pota goal <command> --help` lista as opções de um comando.
- Claim receipt: quando o Stop gate bloqueia (ou o loop guard deixa uma parada passar) enquanto o goal ainda esta ativo, e a ultima resposta afirma conclusao ou que as verificacoes passaram, o hook acrescenta uma frase que nomeia a afirmacao para o agent corrigi-la perante o usuario ou registrar a evidencia. Nunca muda a decisao de parada, ignora blocos de codigo, codigo inline e linhas citadas, e le apenas o campo `last_assistant_message` do host (Claude Code; Codex conforme sua documentacao; Antigravity nao o passa). `POTA_CLAIM_RECEIPT=0` desativa. Nesse mesmo bloqueio, se a última resposta deixa algo sem verificar sem dizer por quê, mais uma frase pede para verificar agora ou indicar o motivo; sozinha ela nunca bloqueia.
- Memory paths: uma nota de `docs/memory` pode ter `Paths: <prefixos de caminho relativos ao repositorio ou globs, separados por virgula>` sob a linha `Summary:` (no maximo 8 entradas; `*` corresponde a um segmento de caminho, `**` a varios). Apos uma edicao bem-sucedida, o hook PostToolUse nomeia ate 3 notas cujos caminhos coincidem com o arquivo editado, uma vez por nota e sessao; as demais sao nomeadas em edicoes posteriores. `pota memory check` informa entradas invalidas como `paths-invalid`.
- Heavy plan review: no Heavy Path, a task `heavy-design` tambem exige evidencia `planReview`. Um reviewer separado, somente leitura, no tier mais forte, aprova por padrao e rejeita apenas por blockers confirmados em arquivos do repositorio; uma nova revisao e depois um blocker.
- Escalation e learnings: um worker que nao consegue terminar no seu tier comeca o relatorio final com `ESCALATE: <reason>` e o orchestrator refaz o dispatch um tier acima (parando no model ceiling). Os workers terminam os relatorios com `LEARNINGS:`; o orchestrator os acrescenta a `## Learnings` do plano, os repassa as tasks seguintes e os usa na decisao de promocao para a memoria.
- Relatorios de progresso: a cada inicio e conclusao de task e impresso um bloco `Pota progress:` (o roteiro, o que foi concluido com sua evidencia e o que vem a seguir) que o agente repassa ao usuario, de modo que o trabalho fica visivel sem o painel DAG. Quando a evidencia e uma imagem, ela e registrada com `goal verify --artifact` e o agente a anexa a mensagem. Uma task que construiu ou alterou a UI a mostra antes de a proxima task comecar, e um item do pedido que ficar de fora e avisado antes de o trabalho comecar. Um goal sem sessao dona bloqueia a parada de uma sessao sem relacao apenas uma vez.

## DAG Panel

Todos os hosts mostram o goal atual do Pota como um painel DAG, com uma coluna por wave. O Claude Code o desenha com o seu próprio painel mod; desde 2.3.0, o Antigravity e o Codex / ChatGPT Desktop mostram o mesmo painel como uma MCP App servida pelo servidor MCP local `pota-dag` do plugin. O painel tem as mesmas partes nos três hosts:

- Quatro abas: DAG (o grafo de waves, com as visões anterior, atual, próxima e tudo; tudo é a padrão), Diff, Plan e Agents & Stats.
- Diff lista os arquivos alterados do working tree com as contagens de linhas adicionadas e removidas. Executa comandos Git somente leitura e nunca mostra o conteúdo dos arquivos; caminhos que parecem conter segredos (`.env*`, `service-account*.json`, arquivos de chave e de certificado e semelhantes) são marcados como sensíveis e não recebem link.
- Plan mostra uma visão geral do plano ativo: título, goal, pedido atual e progresso da checklist.
- Agents & Stats mostra o agent, o model e o effort registrados para cada task e os goals recentes do repositório. No Antigravity, os transcripts da sessão acrescentam o model real, o effort e as contagens de tokens.
- Selecionar qualquer nó abre um inspetor com os evidence receipts da task e o diff stat do seu `writeScope`.
- Os controles pausam e retomam o goal e ligam ou desligam o gate de aprovação manual de uma task (veja `pota goal gate` em [Commands](#commands)).
- O inspector de uma task bloqueada (`blocked`) tem um botão Retry: ele executa `goal retry --task <id>` (MCP App: a ação `retry_task` de `pota_dag_action`, exclusiva do app), que devolve a task a `pending` e apaga os seus receipts. O painel nunca inicia um worker; o orchestrator faz o dispatch da task repetida para um worker novo e registra `goal assign` de novo.

### Claude Code (mod)

Exige um Claude Code com suporte a mods (escrito para a API de mods do Claude Code 2.1.325); em uma surface sem gráficos, como o terminal, mostra uma lista de texto.

- `/dag [previous|current|next|all|dag|diff|plan|stats|refresh|close]` abre o painel nessa visão ou aba. Uma ligação concluída é uma linha contínua; uma em andamento é tracejada, com um ponto que se move.
- Ele abre uma vez automaticamente depois de `pota goal start` e `pota goal replan`. Se você o fechar, não reabre para o mesmo goal.
- Ele relê o estado do goal quando um comando de goal é executado e a cada 30 segundos.
- Selecionar uma task em execução abre a conversa do subagent que trabalha nela. Uma task que a sessão principal faz ela mesma, e toda task numa surface sem uma visão principal para alternar (o app desktop), abre em vez disso o inspetor dentro do painel.

### Antigravity and Codex / ChatGPT Desktop (MCP App)

- O servidor `pota-dag` é registrado pelo plugin (Antigravity: `mcp_config.json` da raiz; Codex / ChatGPT Desktop: `.codex-plugin/mcp.json`) e executa `scripts/pota-dag-mcp.mjs` via stdio, sem dependências.
- O agente chama a ferramenta `open_pota_dag` logo após `goal start` e quando retoma um goal ativo. Para abrir o painel você mesmo, use a skill `pota-dag`: `/pota-dag` no Antigravity, `$pota-dag` no Codex (um plugin do Codex não pode registrar um slash command). O Antigravity também oferece o painel como uma entrada da barra lateral e como um painel auxiliar.
- `open_pota_dag` devolve ao modelo só um pequeno resumo; o painel carrega os seus dados por conta própria. Os controles de pausar, retomar e de gate só funcionam em workspaces que os hooks do Pota registraram como ativos recentemente (`~/.pota/hosts/antigravity-dag/workspaces.json`).
- O inspetor pode enviar à conversa uma mensagem de acompanhamento que pede ao agente para revisar uma task.
- Se o servidor estiver fora do ar no Antigravity, o agente executa `node "<pluginRoot>/scripts/pota-dag-mcp.mjs" ensure` e tenta de novo uma vez; um painel indisponível nunca bloqueia o trabalho.

## Antigravity Compatibility

O Pota suporta a CLI do Antigravity (`agy`); o IDE do Antigravity não é suportado. O manifest do plugin é o `plugin.json` da raiz, e os hooks são o `hooks.json` da raiz, que executa `scripts/pota-state-antigravity.mjs` a partir da pasta do plugin. Esse adaptador associa os eventos do Antigravity aos hooks do Pota:

- `SessionStart` adiciona a cápsula da sessão e a linha `Pota CLI:`.
- O Antigravity não tem evento de prompt, então o primeiro `PreInvocation` de cada prompt adiciona o contexto do prompt.
- `PostToolUse` em `write_to_file`, `replace_file_content` e `multi_replace_file_content` executa o comment checker e o lembrete do goal; o resultado entra no próximo `PreInvocation`.
- `Stop` mantém o agente trabalhando enquanto o goal ativo tiver uma task inacabada. Não há `SubagentStop`.

As skills são chamadas como `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory` e `/pota-dag`; workflows não fazem parte dos plugins do Antigravity. O `mcp_config.json` da raiz registra o servidor MCP `pota-dag` para o [painel DAG](#dag-panel). O adaptador segue a documentação de hooks do Antigravity; o seu comportamento numa sessão real do `agy` ainda não foi verificado.

## Locale Policy

As instrucoes reutilizaveis do Pota sao escritas em English para global use. User-visible output e documentation, plans e memory artifacts gerados ou atualizados devem seguir o OS locale configurado, a menos que o usuario peca explicitamente outro idioma. Isso inclui conteudo em `MEMORY.md`, `PLAN.md`, `docs/memory` e `docs/plan`. A CLI localiza mensagens comuns para `en`, `ko`, `ja`, `zh`, `es`, `fr`, `de` e `pt`, e volta para English em unsupported locales. O texto `statusMessage` dos Codex hooks permanece static English, enquanto hook command output e English ou Korean.

## Delegation

- `explorer`: lida com read-only codebase discovery, impact analysis, pattern searches e read-only verification quando disponivel.
- `designer`: cuida do design visual: rascunhos de UI frontend, layouts, marcação, CSS/estilos, tokens de design, componentes de apresentação simples, ícones e ilustrações SVG, personagens, animações e imagens bitmap, sem alterar a lógica de negócio ou contratos de API/estado (roda nativamente no Gemini no Antigravity; no Claude Code/Codex delega ao Gemini pela CLI `agy`, com fallback para o modelo atual do host quando o `agy` não consegue terminar).
- `worker`: lida com bounded implementation ou verification tasks com file ownership claro.
- Main session: mantem urgent blocking work local quando o proximo passo depende imediatamente do resultado.

Todo delegation prompt usa seis sections: TASK, EXPECTED OUTCOME, REQUIRED TOOLS, MUST DO, MUST NOT DO, CONTEXT.

### Gemini Delegation From Claude Code

No Claude Code, o `designer` executa `agy -p` para que o Gemini edite arquivos de UI e crie gráficos. **O prompt da tarefa e os arquivos do repositório que o `agy` lê são enviados ao Google Gemini.** O Pota não pode conceder essa permissão por você e nunca altera suas configurações sem sua aprovação explícita. Sem uma configuração, o auto mode pode recusar a chamada (`[Unsanctioned Communication]`); nesse caso, o `designer` faz o trabalho com o modelo do host e informa a recusa. O `pota doctor` mostra se há uma configuração (`agy-delegation:`).

Se o `agy` estiver instalado e você ainda não tiver decidido, o Pota pergunta uma vez, logo antes da primeira chamada ao `designer`. Se você aceitar, `pota agy allow` adiciona a frase de `autoMode.allow` abaixo a `~/.claude/settings.json` e mantém o restante como está. Se recusar, `pota agy decline` registra isso em `~/.pota/agy-delegation.json`; o Pota não pergunta de novo e o modelo do host faz o trabalho. No auto mode, o Claude não pode ampliar as próprias permissões, então o Pota mostra o comando `allow` para você executar. `pota agy status` mostra a escolha atual, e você pode executar os dois comandos quando quiser. `pota agy decline` interrompe a delegação, mas mantém a frase nas suas configurações. Se você permitiu a delegação antes da versão 2.18.0, essa frase cobre apenas edições de UI. O Pota pergunta mais uma vez, e `pota agy allow` a substitui pela frase abaixo.

As imagens bitmap vêm do gerador de imagens do Antigravity. Se um hook global do `agy` responder `ask` a cada chamada de ferramenta, o `agy -p` recusa a geração de imagens, e o modelo do host não consegue criar bitmaps. Nesse caso, o `designer` informa `Image needed:` com o prompt em vez de entregar outra coisa, e você pode criar a imagem no Antigravity. O mesmo acontece se você recusar a delegação ou se o `agy` não estiver instalado.

Para o auto mode, adicione isto a `~/.claude/settings.json`. O Claude Code ignora `autoMode` nas configurações do projeto. O classifier continua verificando cada chamada:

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

Para os outros modos de permissão, permita o próprio comando. Esta regra também funciona no auto mode, mas as chamadas correspondentes deixam de passar pelo classifier:

```json
{
  "permissions": {
    "allow": ["Bash(agy -p *)"],
    "deny": ["Bash(agy *--dangerously-skip-permissions*)"]
  }
}
```

O Pota considera apenas `~/.claude/settings.json` e o seu próprio `.claude/settings.local.json`, não as regras versionadas no repositório nem as passadas com `claude --settings`. O `agy` é executado com configurações válidas apenas para aquela execução: ele pode ler e editar arquivos do repositório e listá-los com `ls` e `git ls-files`, os demais comandos de shell são negados e suas configurações globais do `agy` não mudam.
