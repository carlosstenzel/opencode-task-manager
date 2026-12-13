import {
  Command,
  ComposerPill,
  type ComposerPillView,
  MenuItem,
  Panel,
  type PanelTab,
  Plugin,
  Slot,
  Style,
  type SessionPanelMenuItem,
} from "@opencode/plugin/gui"
import type { SessionMessageInfo } from "@opencode/client/promise"
import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import {
  currentTodo,
  progress,
  sessionSnapshot,
  statusLabel,
  todoCounts,
  tone,
  type Todo,
  type TodoFilter,
  type TodoOrigin,
  type TodoStatus,
} from "./todos"
import { css } from "./style"

type Filter = TodoFilter
const cycle: TodoStatus[] = ["pending", "in_progress", "completed", "cancelled"]

export default Plugin.define({
  i18n: {
    en: {
      "todos.tab": "Tasks",
      "todos.title": "Session tasks",
      "todos.count": "{{count}} of {{total}} finished",
      "todos.progress": "Task progress",
      "todos.progressValue": "{{percent}}% finished",
      "todos.location": "Tasks: {{count}}/{{total}}",
      "todos.refresh": "Sync todos from the session",
      "todos.refreshed": "Todos synced",
      "todos.empty": "No todos in this session yet.",
      "todos.emptyHint": "The agent adds them by calling the native todowrite tool.",
      "todos.filteredEmpty": "No tasks match this filter.",
      "todos.clearFilter": "Show all tasks",
      "todos.error": "Could not sync todos",
      "todos.noSession": "No session is open",
      "todos.filter.all": "All",
      "todos.filter.pending": "Pending",
      "todos.filter.in_progress": "In progress",
      "todos.filter.completed": "Completed",
      "todos.filter.cancelled": "Cancelled",
      "todos.status.pending": "Pending",
      "todos.status.in_progress": "In progress",
      "todos.status.completed": "Completed",
      "todos.status.cancelled": "Cancelled",
      "todos.checkbox": "Mark \"{{content}}\" as completed",
      "todos.uncheck": "Mark \"{{content}}\" as pending",
      "todos.cycle": "Change status of \"{{content}}\"",
      "todos.origin": "Go to origin",
      "todos.origin.tooltip":
        "Best effort: focuses the session and drafts a reference to the tool call. The app has no API to scroll the timeline to a message.",
      "todos.origin.draft":
        "Show the native todowrite call {{tool}} from assistant message {{message}} that set this task. What changed here?",
      "todos.origin.drafted": "Reference drafted in the composer",
      "todos.origin.copied": "Origin reference copied",
      "todos.origin.hint": "No composer here; the reference is on your clipboard.",
      "todos.prompt":
        "Please call the native `todowrite` tool to set the task \"{{content}}\" to {{status}}, keeping all other tasks and their statuses exactly as they are. Do not change anything else.",
      "todos.prompt.sent": "Instruction sent to the agent",
      "todos.prompt.detail": "The todo changes when the agent calls todowrite; this panel never edits it directly.",
      "todos.prompt.failed": "Could not send the instruction",
      "todos.openPanel": "Open tasks panel",
      "todos.focus": "Focus task in panel: {{content}}",
      "todos.none": "There is no next task to complete",
      "todos.command.open": "Tasks: open panel",
      "todos.command.refresh": "Tasks: sync from session",
      "todos.command.done": "Tasks: mark next one done",
    },
    pt: {
      "todos.tab": "Tarefas",
      "todos.title": "Tarefas da sessão",
      "todos.count": "{{count}} de {{total}} finalizadas",
      "todos.progress": "Progresso das tarefas",
      "todos.progressValue": "{{percent}}% concluído",
      "todos.location": "Tarefas: {{count}}/{{total}}",
      "todos.refresh": "Sincronizar tarefas da sessão",
      "todos.refreshed": "Tarefas sincronizadas",
      "todos.empty": "Ainda não há tarefas nesta sessão.",
      "todos.emptyHint": "O agente as adiciona chamando a ferramenta nativa todowrite.",
      "todos.filteredEmpty": "Nenhuma tarefa corresponde a este filtro.",
      "todos.clearFilter": "Mostrar todas as tarefas",
      "todos.error": "Não foi possível sincronizar as tarefas",
      "todos.noSession": "Nenhuma sessão aberta",
      "todos.filter.all": "Todos",
      "todos.filter.pending": "Pendentes",
      "todos.filter.in_progress": "Em andamento",
      "todos.filter.completed": "Concluídas",
      "todos.filter.cancelled": "Canceladas",
      "todos.status.pending": "Pendente",
      "todos.status.in_progress": "Em andamento",
      "todos.status.completed": "Concluída",
      "todos.status.cancelled": "Cancelada",
      "todos.checkbox": "Marcar \"{{content}}\" como concluída",
      "todos.uncheck": "Marcar \"{{content}}\" como pendente",
      "todos.cycle": "Alterar o status de \"{{content}}\"",
      "todos.origin": "Ir para origem",
      "todos.origin.tooltip":
        "Melhor esforço: foca a sessão e prepara uma referência à chamada da ferramenta. O app não tem API para rolar a linha do tempo até uma mensagem.",
      "todos.origin.draft":
        "Mostre a chamada nativa todowrite {{tool}} da mensagem do assistente {{message}} que definiu esta tarefa. O que mudou aqui?",
      "todos.origin.drafted": "Referência preparada no compositor",
      "todos.origin.copied": "Referência da origem copiada",
      "todos.origin.hint": "Não há compositor aqui; a referência está na área de transferência.",
      "todos.prompt":
        'Chame a ferramenta nativa `todowrite` para definir a tarefa "{{content}}" como {{status}}, mantendo todas as outras tarefas e seus status exatamente como estão. Não altere mais nada.',
      "todos.prompt.sent": "Instrução enviada ao agente",
      "todos.prompt.detail": "A tarefa muda quando o agente chama todowrite; este painel nunca a edita diretamente.",
      "todos.prompt.failed": "Não foi possível enviar a instrução",
      "todos.openPanel": "Abrir painel de tarefas",
      "todos.focus": "Focar tarefa no painel: {{content}}",
      "todos.none": "Não há próxima tarefa para concluir",
      "todos.command.open": "Tarefas: abrir painel",
      "todos.command.refresh": "Tarefas: sincronizar da sessão",
      "todos.command.done": "Tarefas: marcar a próxima como concluída",
    },
  },

  setup(ctx) {
    const ui = ctx.ui
    const panelKey = () => `${ctx.id}:main`
    const session = () => ctx.sessions.current()

    const messages = createMemo<readonly SessionMessageInfo[]>(() => {
      const current = session()
      return current ? current.server.data.session.message.list(current.id) : []
    })
    const boundary = createMemo(() => {
      const current = session()
      return current ? current.server.data.session.get(current.id)?.revert?.messageID : undefined
    })
    const view = createMemo(() => {
      const list = messages()
      const cut = boundary()
      const { todos, origins } = sessionSnapshot(list, cut)
      return { todos, origins, stats: progress(todos), counts: todoCounts(todos) }
    })

    const [filter, setFilter] = createSignal<Filter>("all")
    const [focused, setFocused] = createSignal<number | undefined>(undefined)
    const [busy, setBusy] = createSignal(false)
    let listEl: HTMLDivElement | undefined

    const statusNames = (): Record<TodoStatus, string> => ({
      pending: ctx.t("todos.status.pending"),
      in_progress: ctx.t("todos.status.in_progress"),
      completed: ctx.t("todos.status.completed"),
      cancelled: ctx.t("todos.status.cancelled"),
    })

    const filtered = createMemo(() => {
      const chosen = filter()
      return chosen === "all" ? view().todos : view().todos.filter((todo) => todo.status === chosen)
    })

    async function refresh(manual = false) {
      const current = session()
      if (!current) return
      setBusy(true)
      try {
        await current.server.data.session.message.sync(current.id)
        if (manual) ctx.toast.show({ title: ctx.t("todos.refreshed"), variant: "success" })
      } catch (cause) {
        ctx.toast.show({
          title: ctx.t("todos.error"),
          description: cause instanceof Error ? cause.message : String(cause),
          variant: "error",
        })
      } finally {
        setBusy(false)
      }
    }

    function clip(text: string) {
      return text.length > 160 ? `${text.slice(0, 157)}...` : text
    }

    async function instruct(content: string, target: TodoStatus) {
      const current = session()
      if (!current) {
        ctx.toast.show({ title: ctx.t("todos.noSession"), variant: "error" })
        return
      }
      const text = ctx.t("todos.prompt", {
        content: clip(content),
        status: statusLabel(target, statusNames()),
      })
      try {
        await current.server.client.session.prompt({ sessionID: current.id, text })
        ctx.toast.show({
          title: ctx.t("todos.prompt.sent"),
          description: ctx.t("todos.prompt.detail"),
          variant: "success",
        })
      } catch (cause) {
        ctx.toast.show({
          title: ctx.t("todos.prompt.failed"),
          description: cause instanceof Error ? cause.message : String(cause),
          variant: "error",
        })
      }
    }

    function cycleStatus(todo: Todo) {
      const at = cycle.indexOf(todo.status)
      void instruct(todo.content, cycle[(at + 1) % cycle.length]!)
    }

    function toggle(todo: Todo) {
      void instruct(todo.content, todo.status === "completed" ? "pending" : "completed")
    }

    function openPanel() {
      const current = session()
      if (current) ctx.layout.open(panelKey(), current)
    }

    // The host clips panel overflow without scrolling, so the list owns its
    // scroll offset and persists it per session through the host layout API.
    function saveScroll(el: HTMLDivElement) {
      const current = session()
      if (current) ctx.layout.scroll.set(current, panelKey(), { x: el.scrollLeft, y: el.scrollTop })
    }

    function restoreScroll(el: HTMLDivElement) {
      const current = session()
      if (!current) return
      el.scrollTop = ctx.layout.scroll.get(current, panelKey())?.y ?? 0
    }

    function scrollFocusedRow() {
      const index = focused()
      if (index === undefined || !listEl) return
      listEl.querySelectorAll<HTMLElement>(".tm-row")[index]?.scrollIntoView({ block: "nearest" })
    }

    createEffect(() => {
      focused()
      queueMicrotask(scrollFocusedRow)
    })

    createEffect(() => {
      const current = session()
      if (!current || !listEl) return
      listEl.scrollTop = ctx.layout.scroll.get(current, panelKey())?.y ?? 0
      queueMicrotask(scrollFocusedRow)
    })

    function focusTodo(todo: Todo) {
      const index = view().todos.indexOf(todo)
      if (index === -1) return
      setFilter("all")
      setFocused(index)
      openPanel()
      queueMicrotask(scrollFocusedRow)
    }

    function goToOrigin(origin: TodoOrigin) {
      const current = session()
      if (current) {
        const open = ctx.tabs.list().find((tab) => tab.key === current.tab)
        if (open) ctx.tabs.focus(open.key)
        else ctx.tabs.open({ server: current.server.id, id: current.id }, { focus: true })
      }
      const text = ctx.t("todos.origin.draft", { tool: origin.toolID, message: origin.messageID })
      const composer = ctx.screen.current()?.composer
      if (current && composer && session()?.id === current.id) {
        composer.insert(text)
        composer.focus()
        ctx.toast.show({
          title: ctx.t("todos.origin.drafted"),
          description: ctx.t("todos.origin.tooltip"),
          variant: "default",
        })
      } else {
        void ctx.system
          .copy(text)
          .then(() =>
            ctx.toast.show({
              title: ctx.t("todos.origin.copied"),
              description: ctx.t("todos.origin.hint"),
              variant: "default",
            }),
          )
          .catch((cause) =>
            ctx.toast.show({
              title: ctx.t("todos.error"),
              description: cause instanceof Error ? cause.message : String(cause),
              variant: "error",
            }),
          )
      }
    }

    const mainTab = {
      id: "main",
      get title() {
        return ctx.t("todos.tab")
      },
      closable: "compact",
      fallback: true,
    } satisfies PanelTab

    ctx.add(Style, css)

    ctx.add(Panel, {
      id: "main",
      region: "side",
      width: "narrow",
      list: (input) => (input.open.includes("main") ? [mainTab] : []),
      render: () => {
        const filters: { id: Filter; label: string }[] = [
          { id: "all", label: ctx.t("todos.filter.all") },
          { id: "pending", label: ctx.t("todos.filter.pending") },
          { id: "in_progress", label: ctx.t("todos.filter.in_progress") },
          { id: "completed", label: ctx.t("todos.filter.completed") },
          { id: "cancelled", label: ctx.t("todos.filter.cancelled") },
        ]

        return (
          <div class="tm-root" aria-busy={busy()}>
            <div class="tm-header">
              <span class="tm-title">{ctx.t("todos.title")}</span>
              <span class="tm-chip" title={ctx.t("todos.count", { count: view().stats.done, total: view().stats.total })}>
                {view().stats.done}/{view().stats.total}
              </span>
              <ui.Tooltip value={ctx.t("todos.refresh")} placement="bottom">
                <ui.IconButton
                  icon="outline-rotate-clockwise"
                  size="small"
                  label={ctx.t("todos.refresh")}
                  busy={busy()}
                  onClick={() => void refresh(true)}
                />
              </ui.Tooltip>
            </div>

            <div
              class="tm-progress"
              role="progressbar"
              aria-label={ctx.t("todos.progress")}
              aria-valuenow={view().stats.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuetext={ctx.t("todos.progressValue", { percent: view().stats.percent })}
            >
              <div class="tm-progress-fill" style={{ width: `${view().stats.percent}%` }} />
            </div>

            <div class="tm-filters" role="tablist">
              <For each={filters}>
                {(item) => (
                  <button
                    type="button"
                    role="tab"
                    class="tm-filter"
                    data-active={filter() === item.id ? "true" : "false"}
                    aria-selected={filter() === item.id}
                    onClick={() => setFilter(item.id)}
                  >
                    {item.label}
                    <span class="tm-filter-count">{view().counts[item.id]}</span>
                  </button>
                )}
              </For>
            </div>

            <Show
              when={view().todos.length > 0}
              fallback={
                <div class="tm-state">
                  <ui.Icon name="check" size="large" />
                  <span>{ctx.t("todos.empty")}</span>
                  <span>{ctx.t("todos.emptyHint")}</span>
                </div>
              }
            >
              <Show
                when={filtered().length > 0}
                fallback={
                  <div class="tm-state">
                    <span>{ctx.t("todos.filteredEmpty")}</span>
                    <button type="button" class="tm-clear-filter" onClick={() => setFilter("all")}>
                      {ctx.t("todos.clearFilter")}
                    </button>
                  </div>
                }
              >
                <div
                  class="tm-list"
                  ref={(el) => {
                    listEl = el
                    restoreScroll(el)
                    queueMicrotask(scrollFocusedRow)
                  }}
                  onScroll={(event) => saveScroll(event.currentTarget)}
                >
                  <For each={filtered()}>
                    {(todo) => {
                      const index = view().todos.indexOf(todo)
                      const origin = () => view().origins[index]
                      const checkLabel = () =>
                        todo.status === "completed"
                          ? ctx.t("todos.uncheck", { content: todo.content })
                          : ctx.t("todos.checkbox", { content: todo.content })
                      return (
                        <div class="tm-row" data-tone={tone(todo.status)} data-focused={focused() === index ? "true" : "false"}>
                          <span class="tm-check" title={checkLabel()}>
                            <ui.Switch
                              checked={todo.status === "completed"}
                              onChange={() => toggle(todo)}
                              label={checkLabel()}
                              hideLabel
                            />
                          </span>
                          <button
                            type="button"
                            class="tm-status"
                            data-tone={tone(todo.status)}
                            title={ctx.t("todos.cycle", { content: todo.content })}
                            onClick={() => cycleStatus(todo)}
                          >
                            {statusLabel(todo.status, statusNames())}
                          </button>
                          <span class="tm-text" title={todo.content}>
                            {todo.content}
                          </span>
                          <ui.Tooltip value={ctx.t("todos.origin.tooltip")} placement="left">
                            <span onClick={(event) => event.stopPropagation()}>
                              <ui.IconButton
                                icon="arrow-right"
                                size="small"
                                label={ctx.t("todos.origin")}
                                disabled={!origin()}
                                onClick={() => origin() && goToOrigin(origin()!)}
                              />
                            </span>
                          </ui.Tooltip>
                        </div>
                      )
                    }}
                  </For>
                </div>
              </Show>
            </Show>
          </div>
        )
      },
    })

    ctx.add(MenuItem, () => {
      const current = session()
      return {
        menu: "session.panel",
        id: "open",
        title: ctx.t("todos.openPanel"),
        icon: "check",
        opened: !!current && ctx.layout.state(panelKey(), current) !== "closed",
        run: () => openPanel(),
      } satisfies SessionPanelMenuItem
    })

    ctx.add(Slot, {
      at: "session.panel.end",
      render: () => (
        <ui.Tooltip value={ctx.t("todos.openPanel")}>
          <ui.IconButton icon="check" label={ctx.t("todos.openPanel")} onClick={() => openPanel()} />
        </ui.Tooltip>
      ),
    })

    ctx.add(Slot, {
      at: "session.location.menu",
      render: () => (
        <ui.MenuItem
          label={ctx.t("todos.location", { count: view().stats.done, total: view().stats.total })}
          icon="check"
          onSelect={() => openPanel()}
        />
      ),
    })

    ctx.add(ComposerPill, {
      id: "todos",
      show: (): ComposerPillView | undefined => {
        const { todos, stats } = view()
        if (!todos.length) return undefined
        const next = currentTodo(todos)
        return {
          label: ctx.t("todos.location", { count: stats.done, total: stats.total }),
          icon: "check",
          title: ctx.t("todos.title"),
          rows: next
            ? [
                {
                  id: "focus",
                  label: ctx.t("todos.focus", { content: clip(next.content) }),
                  icon: "arrow-right",
                  run: () => focusTodo(next),
                },
              ]
            : [],
          run: () => openPanel(),
        }
      },
    })

    ctx.add(Command, () => ({
      id: "open",
      title: ctx.t("todos.command.open"),
      run: () => openPanel(),
    }))

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("todos.command.refresh"),
      run: () => void refresh(true),
    }))

    ctx.add(Command, () => ({
      id: "done",
      title: ctx.t("todos.command.done"),
      run: () => {
        const next = currentTodo(view().todos)
        if (!next) {
          ctx.toast.show({ title: ctx.t("todos.none"), variant: "default" })
          return
        }
        void instruct(next.content, "completed")
      },
    }))
  },
})
