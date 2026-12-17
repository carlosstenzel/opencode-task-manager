# @carlosstenzel/opencode-task-manager

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-task-manager)

Um plugin GUI para o **OpenCode Desktop** (o app desktop em Rust) que mostra as tarefas **nativas do `todowrite`** do agente em um painel lateral, com caixas de seleção, progresso, filtros de status e uma ação "ir para a origem" que rola a linha do tempo até a chamada `todowrite` de origem.

A parte GUI usa a API atual de plugins do desktop (`plugin.toml` + `init.js` em CommonJS, contrato `1.21`). Não é mais o antigo bundle Electron/SolidJS `@opencode/plugin/gui`.

## Recursos

- Painel lateral compacto: título, chip de progresso `N/M` e botão de atualizar, barra de progresso e filtros (**Todas / Pendentes / Em andamento / Concluídas / Canceladas**).
- Cada linha mostra uma caixa de seleção, um chip de status (clique para ciclar `pending → in_progress → completed → cancelled`), o texto da tarefa e um botão **Ir para origem**.
- As tarefas **não** são estado do plugin. Elas são derivadas como o app faz: a entrada da última chamada **concluída** de `todowrite` na lista de mensagens da sessão, parando antes de um limite de reversão (revert). Status: `pending`, `in_progress`, `completed`, `cancelled`.
- Clicar na caixa (ou no chip de status) **não** altera o estado do servidor diretamente. Envia uma instrução curta ao agente pelo endpoint de prompt do servidor, pedindo que ele chame `todowrite` com aquela tarefa exata no novo status, mantendo as demais intactas. Um toast confirma o envio.
- **Ir para origem** usa `Timeline.ScrollToMessage(sessionId, messageID, { highlight: true })` para trocar para a sessão, carregar histórico mais antigo se necessário, rolar até a mensagem de origem e destacá-la. Se a linha do tempo não conseguir chegar até ela, o plugin foca a aba da sessão e insere/copia a referência `todowrite` como alternativa.
- Entrada no menu `+` da região lateral, botão na faixa de abas do painel, linha `Tarefas: N/M` no menu de localização da sessão e uma pill acima do compositor com o progresso e uma linha que foca a tarefa atual no painel.
- Comandos da paleta: `Gerenciador de Tarefas: Abrir painel de tarefas`, `Gerenciador de Tarefas: Atualizar tarefas` e `Gerenciador de Tarefas: Concluir próxima tarefa`.
- Apenas tokens semânticos de tema (`bg-base`, `surface-hover`, `status-success` etc.); claro/escuro e RTL ficam a cargo do host.
- Locales em inglês e português do Brasil (`gui/locales/en.json`, `gui/locales/pt.json`).

## Prévia

Imagem ilustrativa com tarefas, ids de mensagem e projetos fictícios (nenhum dado real):

![Painel lateral do gerenciador de tarefas](docs/images/todo-manager-panel.svg)

## Requisitos

- OpenCode Desktop com API de plugins GUI contrato `1.21` (ou um host `1.x` mais novo).
- Tarefas nativas habilitadas na configuração do OpenCode:

```json
{
  "experimental": {
    "todo": true
  }
}
```

Sem `experimental.todo: true` o agente não recebe a ferramenta `todowrite` e o painel ficará vazio até que alguma sessão produza uma chamada concluída. O plugin não altera sua configuração global.

O plugin solicita a capacidade `server-write` porque alterar uma tarefa envia um prompt ao agente (`POST /api/session/{id}/prompt`). O app desktop pede confirmação na primeira execução e lista a capacidade solicitada.

## Instalação

Instale o pacote:

```sh
opencode plugin add @carlosstenzel/opencode-task-manager
```

Ou direto do GitHub:

```sh
opencode plugin add github:carlosstenzel/opencode-task-manager
```

O pacote expõe a pasta do plugin GUI em `./gui-experimental` → `gui/plugin.toml`; o app desktop carrega `gui/init.js`, `gui/todos.js`, `gui/locales/` e `gui/icons/` diretamente. Não há nada para compilar ou empacotar.

Para desenvolvimento local, inicie o desktop apontando para a pasta do plugin:

```sh
opencode-desktop --plugin-dir ./gui
```

Você também pode copiar a pasta `gui/` para `<data>/plugins/task-manager/` (no Linux segue XDG; `~/Library/Application Support/rune-opencode` no macOS; `%APPDATA%\rune-opencode` no Windows). Na primeira execução, aceite o aviso **Enable plugin "Task Manager"?**. `opencode-desktop --plugin-index` lista os plugins carregados e suas contribuições.

A entrada do servidor (`src/index.ts`) é intencionalmente mínima: a ferramenta nativa `todowrite` não precisa de contraparte no servidor. A parte GUI lê as chamadas da ferramenta já presentes na lista de mensagens de cada sessão.

## Como funciona "ir para a origem"

`Timeline.ScrollToMessage` (disponível desde o contrato 1.15) troca para a sessão quando conhecida, carrega histórico mais antigo, rola a linha do tempo até a mensagem e a destaca quando `{ highlight: true }` é passado. Se a linha do tempo informar que não consegue chegar à mensagem, o plugin abre a aba da sessão e insere um rascunho de referência no compositor ou copia a referência `todowrite` para a área de transferência. Nada é enviado automaticamente.

## Desenvolvimento

```sh
npm install
npm test
npm run typecheck
npm pack --dry-run
```

Não existe etapa de build da GUI: o app desktop carrega o código CommonJS em `gui/` diretamente. Use `opencode-desktop --plugin-dir ./gui` (ou `--plugin-hot` em um build de desenvolvimento) para testar mudanças. O código do plugin é verificado com `tsc --noEmit -p gui/tsconfig.json` contra as declarações do contrato de `@opencode/plugin`.

## Publicação

As versões são publicadas por tag; não execute `npm publish` manualmente.

1. Escolha uma versão estável maior que o `latest` atual no npm.
2. Em um PR, execute `npm version X.Y.Z --no-git-tag-version`, que atualiza `package.json` e `package-lock.json`; mantenha o `version` de `gui/plugin.toml` em sincronia. Faça o merge somente depois que o CI passar.
3. Crie e envie a tag `vX.Y.Z` para o commit do merge.
4. O workflow de release valida a tag com `scripts/verify-release-tag.mjs`, repete todas as verificações, publica via OIDC e cria a GitHub Release.
5. Verifique a versão/proveniência no npm e as notas da release.

### Configuração única do npm Trusted Publisher

Configure o Trusted Publisher do pacote com estes campos exatos:

- Owner: `carlosstenzel`
- Repositório: `opencode-task-manager`
- Workflow: `release.yml`
- Ambiente: nenhum (deixe vazio)
- Ação permitida: `npm publish` direto

Nenhum token npm de longa duração é usado. As versões no npm são imutáveis: uma versão que falhou não deve ser reutilizada com código-fonte diferente. Conclua a primeira publicação em até 2 dias após cadastrar o Trusted Publisher — o npm expira uma configuração que não completou uma primeira publicação nesse prazo.

O `prepack` executa `typecheck` e `test` antes de empacotar.

## Licença

MIT — veja `LICENSE`.
