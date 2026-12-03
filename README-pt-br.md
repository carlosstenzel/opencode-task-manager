# @carlosstenzel/opencode-task-manager

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-task-manager)

Um plugin GUI para o **OpenCode Desktop (Electron)** que mostra as tarefas **nativas do `todowrite`** do agente em um painel lateral, com caixas de seleção, progresso, filtros de status e uma ação de "ir para a origem" com melhor esforço.

> Não confundir com o Rune do OpenCode: o Rune usa plugins em Luau e não carrega a API `gui-experimental` deste pacote.

## Recursos

- Painel lateral compacto: título, chip de progresso `N/M` e botão de sincronizar, barra de progresso e filtros (**Todos / Pendentes / Em andamento / Concluídas / Canceladas**).
- Cada linha mostra uma caixa de seleção, um chip de status (clique para ciclar `pendente → em andamento → concluída → cancelada`) e um botão **Ir**.
- As tarefas **não** são estado do plugin. Elas são derivadas exatamente como o app faz: a entrada da última chamada **concluída** de `todowrite` na lista de mensagens da sessão, parando antes de um limite de reversão (revert). Statuses: `pending`, `in_progress`, `completed`, `cancelled`.
- Clicar na caixa (ou no chip de status) **não** altera o estado do servidor diretamente. Envia uma instrução curta ao agente via `session.prompt`, pedindo que ele chame `todowrite` com aquela tarefa exata no novo status, mantendo as demais intactas. Um toast confirma o envio.
- **Ir para origem** foca/abre a aba da sessão e insere no compositor um rascunho com a mensagem do assistente e o id da chamada `todowrite` de origem. Se não houver compositor, a referência é copiada para a área de transferência. Veja a observação de honestidade abaixo.
- Entrada no menu `+` da região lateral, botão na faixa de abas do painel, linha `Tarefas: N/M` no menu de localização e uma pill acima do compositor com o progresso e uma linha que foca a tarefa atual no painel.
- Comandos da paleta: `Tarefas: abrir painel`, `Tarefas: sincronizar da sessão` e `Tarefas: marcar a próxima como concluída`.
- Visual sensível ao tema: cores derivadas de `currentColor` via `color-mix`, com acentos sutis âmbar/verde/vermelho. Sem fundos fixos de claro/escuro.

## Prévia

Imagem ilustrativa com tarefas, ids de mensagem e projetos fictícios (nenhum dado real):

![Painel lateral do gerenciador de tarefas](docs/images/todo-manager-panel.svg)

## Requisitos

- OpenCode Desktop baseado em Electron com suporte a `@opencode/plugin/gui`.
- Tarefas nativas habilitadas na configuração do OpenCode:

```json
{
  "experimental": {
    "todo": true
  }
}
```

Sem `experimental.todo: true` o agente não recebe a ferramenta `todowrite` e o painel ficará vazio até que alguma sessão produza uma chamada concluída. O plugin não altera sua configuração global.

## Instalação

Instale pelo npm:

```sh
opencode plugin add @carlosstenzel/opencode-task-manager
```

Ou direto do GitHub (npm não é obrigatório):

```sh
opencode plugin add github:carlosstenzel/opencode-task-manager
```

Para verificar:

```sh
opencode plugin list
opencode plugin check
```

Ou adicione manualmente em `~/.config/opencode/opencode.json`:

```json
{
  "plugins": ["@carlosstenzel/opencode-task-manager"]
}
```

A parte GUI é a exportação `./gui-experimental`; `dist/gui-experimental.cjs` é gerado pelo `prepack`. A entrada do servidor (`src/index.ts`) é intencionalmente mínima: a ferramenta nativa não precisa de contraparte no servidor.

## Sobre "ir para a origem" (melhor esforço)

A API GUI do SDK **não oferece** uma forma pública de rolar ou destacar uma mensagem específica da linha do tempo. Por isso este plugin não consegue saltar a linha do tempo até a chamada da ferramenta. O botão **Ir** foca ou abre a aba da sessão de origem e insere um rascunho citando o id da mensagem do assistente e o id da chamada `todowrite`; se não houver compositor, copia essa referência para a área de transferência e mostra um toast. Nada é enviado automaticamente — o rascunho é seu para editar.

## Desenvolvimento

```sh
npm install
npm test
npm run typecheck
npm run build
```

Recompilação contínua:

```sh
npm run dev
npm pack --dry-run
```

## Publicação

As versões são publicadas por tag; não execute `npm publish` manualmente.

1. Escolha uma versão estável maior que o `latest` atual no npm (a versão `0.1.2` existente não pode ser republicada).
2. Em um PR, execute `npm version X.Y.Z --no-git-tag-version`, que atualiza `package.json` e `package-lock.json`; faça o merge somente depois que o CI passar.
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

O `prepack` executa `typecheck` e `build` antes de empacotar.

## Licença

MIT — veja `LICENSE`.
