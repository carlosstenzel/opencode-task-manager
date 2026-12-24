const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const todos = require("./todos.js")

const PANEL_ID = "main"
const PAGE_LIMIT = 50
const MAX_PAGES = 20
const ROW_HEIGHT = 40
const FILTERS = ["all", "pending", "in_progress", "completed", "cancelled"]
const NEXT_STATUS = {
  pending: "in_progress",
  in_progress: "completed",
  completed: "cancelled",
  cancelled: "pending",
}
const STATUS_TONE = {
  pending: "warning",
  in_progress: "accent",
  completed: "success",
  cancelled: "danger",
}

function clip(text, max = 160) {
  const value = String(text == null ? "" : text)
  return value.length > max ? value.slice(0, max - 1) + "…" : value
}

function sessionKey(session) {
  return `${session.serverId || ""}:${session.id}`
}

function sessionToken(session) {
  return `${session.version == null ? "" : session.version}:${session.messagesVersion == null ? "" : session.messagesVersion}`
}

function responseError(res) {
  if (!res) return "no response"
  if (res.error) return String(res.error)
  if (res.text) return String(res.text).slice(0, 300)
  return `HTTP ${res.status || 0}`
}

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n")
  const Sessions = ctx.GetService("Sessions")
  const Server = ctx.GetService("Server")
  const Layout = ctx.GetService("Layout")
  const Tabs = ctx.GetService("Tabs")
  const Timeline = ctx.GetService("Timeline")
  const Composer = ctx.GetService("Composer")
  const System = ctx.GetService("System")
  const Toast = ctx.GetService("Toast")

  const changed = ctx.CreateSignal()
  const cache = new Map()
  const filters = new Map()
  const focused = new Map()
  const expanded = new Set()
  const restored = new Set()
  const connections = []

  let disposed = false
  let invalidateTimer = null
  let expandSeq = 0

  function redraw() {
    if (!disposed) changed.Fire()
  }

  ctx.Disposing.Connect(() => {
    disposed = true
    if (invalidateTimer != null) {
      task.cancel(invalidateTimer)
      invalidateTimer = null
    }
    for (const connection of connections) {
      try {
        if (connection && typeof connection.Disconnect === "function") connection.Disconnect()
      } catch (_) {}
    }
    connections.length = 0
  })

  function localeId() {
    const locale = I18n.Locale()
    if (typeof locale === "string") return locale
    return locale && locale.id ? locale.id : ""
  }

  function getSession(sessionId, server) {
    if (!sessionId) return null
    let session = null
    try {
      session = Sessions.Get(sessionId, server)
    } catch (_) {
      session = null
    }
    if (!session) session = Sessions.Get(sessionId)
    if (!session) {
      const routed = Sessions.Routed()
      if (routed && routed.id === sessionId) session = routed
    }
    return session || null
  }

  function getEntry(session) {
    const key = sessionKey(session)
    let entry = cache.get(key)
    if (!entry) {
      entry = {
        key,
        sessionId: session.id,
        serverId: session.serverId,
        status: "idle",
        snapshot: null,
        error: null,
        token: null,
        attemptedToken: null,
        inflight: false,
        scheduled: false,
        scheduleSeq: 0,
        seq: 0,
        loading: false,
        stale: false,
        rev: 0,
      }
      cache.set(key, entry)
    }
    return entry
  }

  async function fetchSnapshot(session) {
    const encoded = Server.EncodeUri(session.id)
    const options = { server: session.serverId, directory: session.directory }

    let boundary
    try {
      const sessionResponse = await Server.RequestAsync("GET", `/api/session/${encoded}`, undefined, options)
      if (sessionResponse && sessionResponse.ok && sessionResponse.json) {
        const body = sessionResponse.json
        const info = body.data || body
        if (info && info.revert && info.revert.messageID) boundary = info.revert.messageID
      }
    } catch (_) {
      boundary = undefined
    }

    let cursor = null
    let seenBoundary = !boundary
    let fallback = null

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const query = `limit=${PAGE_LIMIT}&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`
      const response = await Server.RequestAsync(
        "GET",
        `/api/session/${encoded}/message?${query}`,
        undefined,
        options,
      )
      if (!response || !response.ok) throw new Error(responseError(response))
      const body = response.json && typeof response.json === "object" ? response.json : {}
      const data = Array.isArray(body.data) ? body.data : []

      for (let index = 0; index < data.length; index += 1) {
        const message = data[index]
        if (!seenBoundary) {
          if (message && message.id === boundary) {
            seenBoundary = true
            continue
          }
          if (!fallback) fallback = todos.findTodoSnapshot([message])
          continue
        }
        const snapshot = todos.findTodoSnapshot([message])
        if (snapshot) return snapshot
      }

      const next = body.cursor && body.cursor.next
      if (!next || next === cursor || data.length === 0) break
      cursor = next
    }

    return fallback || { todos: [], origins: [] }
  }

  function startFetch(session, entry, token, manual) {
    if (entry.inflight) return
    entry.inflight = true
    entry.loading = true
    entry.error = null
    if (!entry.snapshot) entry.status = "loading"
    entry.rev += 1
    const seq = ++entry.seq
    const tokenAtStart = token

    task.spawn(async () => {
      let snapshot
      try {
        snapshot = await fetchSnapshot(session)
      } catch (error) {
        if (seq !== entry.seq) return
        entry.inflight = false
        entry.loading = false
        entry.error = error && error.message ? error.message : String(error)
        if (entry.stale) {
          entry.stale = false
          entry.attemptedToken = null
          entry.token = null
        } else {
          entry.attemptedToken = tokenAtStart
        }
        if (!entry.snapshot) entry.status = "error"
        entry.rev += 1
        if (manual) Toast.Error(I18n.T("todos.error"), entry.error)
        redraw()
        return
      }

      if (seq !== entry.seq) return
      entry.inflight = false
      entry.loading = false
      entry.snapshot = snapshot
      entry.error = null
      entry.status = "ready"
      if (entry.stale) {
        entry.stale = false
        entry.attemptedToken = null
        entry.token = null
      } else {
        entry.attemptedToken = tokenAtStart
        entry.token = tokenAtStart
      }
      entry.rev += 1
      if (manual) Toast.Success(I18n.T("todos.refreshed"))
      redraw()
    })
  }

  function scheduleFetch(session, entry, token, manual) {
    const ticket = ++entry.scheduleSeq
    entry.scheduled = true
    task.defer(() => {
      if (entry.scheduleSeq !== ticket) return
      entry.scheduled = false
      startFetch(session, entry, token, manual)
    })
  }

  function ensure(sessionId, session) {
    if (!session) return null
    const entry = getEntry(session)
    const token = sessionToken(session)
    if (entry.status === "ready" && entry.token === token) return entry
    if (!entry.inflight && !entry.scheduled && entry.attemptedToken !== token) {
      scheduleFetch(session, entry, token, false)
    }
    return entry
  }

  function invalidateAll() {
    for (const entry of cache.values()) {
      entry.attemptedToken = null
      entry.token = null
      if (entry.inflight) entry.stale = true
      else if (entry.status === "error") entry.status = "idle"
    }
    redraw()
  }

  function pruneSessions() {
    for (const [key, entry] of cache) {
      if (getSession(entry.sessionId, entry.serverId)) continue
      cache.delete(key)
      filters.delete(entry.sessionId)
      focused.delete(entry.sessionId)
      for (const expandKey of Array.from(expanded)) {
        if (expandKey.startsWith(entry.sessionId + ":")) expanded.delete(expandKey)
      }
      for (const restoreKey of Array.from(restored)) {
        if (restoreKey.split(":")[1] === entry.sessionId) restored.delete(restoreKey)
      }
    }
  }

  function scheduleInvalidate() {
    if (invalidateTimer != null) return
    invalidateTimer = task.delay(1, () => {
      invalidateTimer = null
      if (!disposed) invalidateAll()
    })
  }

  function connect(signal, callback) {
    if (!signal || typeof signal.Connect !== "function") return
    connections.push(signal.Connect(callback))
  }

  function todoRelevant(type) {
    return (
      type === "session.tool.success" ||
      type === "session.tool.failed" ||
      type.startsWith("session.execution.") ||
      type.startsWith("session.revert")
    )
  }

  function sessionEvents() {
    if (typeof Server.OnEvent !== "function") return null
    try {
      return Server.OnEvent("session.", { server: "*" })
    } catch (_) {
      // OpenCode Desktop rejects cross-server subscriptions from remote-hosted
      // GUI plugins. Fall back to the active server; if the window is on a
      // different server, keep the plugin usable without live event updates.
      try {
        return Server.OnEvent("session.")
      } catch (_) {
        return null
      }
    }
  }

  connect(Sessions.Changed, () => redraw())
  connect(Sessions.RoutedChanged, () => redraw())
  connect(I18n.Changed, () => redraw())
  connect(Server.Connected, () => invalidateAll())
  const events = sessionEvents()
  if (events) {
    connect(events, (event) => {
      if (!event || typeof event.type !== "string") return
      if (event.type === "session.deleted") {
        pruneSessions()
        scheduleInvalidate()
        return
      }
      if (todoRelevant(event.type)) scheduleInvalidate()
    })
  }

  function refresh(sessionId, manual) {
    const session = getSession(sessionId)
    if (!session) {
      if (manual) Toast.Error(I18n.T("todos.error"), I18n.T("todos.noSession"))
      return
    }
    const entry = getEntry(session)
    entry.scheduleSeq += 1
    entry.scheduled = false
    entry.attemptedToken = null
    entry.token = null
    if (entry.inflight) {
      entry.stale = true
      if (manual) redraw()
      return
    }
    startFetch(session, entry, sessionToken(session), Boolean(manual))
    if (manual) redraw()
  }

  function openPanel(sessionId) {
    const id = sessionId || (Sessions.Routed() && Sessions.Routed().id) || ""
    if (!id) {
      Toast.Error(I18n.T("todos.error"), I18n.T("todos.noSession"))
      return
    }
    Layout.OpenPanel(PANEL_ID, { sessionId: id })
  }

  function setFilter(sessionId, filter) {
    filters.set(sessionId, filter)
    focused.delete(sessionId)
  }

  function getFilter(sessionId) {
    return filters.get(sessionId) || "all"
  }

  function expandKey(session, index) {
    return `${session.id}:${index}`
  }

  function toggleExpand(session, index) {
    const key = expandKey(session, index)
    if (expanded.has(key)) expanded.delete(key)
    else expanded.add(key)
    expandSeq += 1
    redraw()
  }

  async function instruct(sessionId, content, status) {
    const session = getSession(sessionId)
    if (!session) {
      Toast.Error(I18n.T("todos.error"), I18n.T("todos.noSession"))
      return
    }
    const text = I18n.T("todos.prompt", {
      content: clip(content),
      status: I18n.T("todos.status." + status),
    })
    try {
      const response = await Server.RequestAsync(
        "POST",
        `/api/session/${Server.EncodeUri(session.id)}/prompt`,
        { text },
        { server: session.serverId, directory: session.directory },
      )
      if (response && response.ok) {
        Toast.Success(I18n.T("todos.prompt.sent"), I18n.T("todos.prompt.detail"))
        scheduleInvalidate()
      } else {
        Toast.Error(I18n.T("todos.prompt.failed"), responseError(response))
      }
    } catch (error) {
      Toast.Error(I18n.T("todos.prompt.failed"), error && error.message ? error.message : String(error))
    }
  }

  function toggle(sessionId, todo) {
    const status = todos.todoFinished(todo) ? "pending" : "completed"
    task.spawn(() => instruct(sessionId, todo.content, status))
  }

  function cycle(sessionId, todo) {
    const status = NEXT_STATUS[todo.status] || "pending"
    task.spawn(() => instruct(sessionId, todo.content, status))
  }

  async function goToOrigin(session, origin) {
    if (!origin) return
    try {
      let scrolled = false
      if (Timeline && typeof Timeline.ScrollToMessage === "function") {
        scrolled = Timeline.ScrollToMessage(session.id, origin.messageID, { highlight: true })
      }
      if (scrolled) {
        Toast.Success(I18n.T("todos.origin"), I18n.T("todos.origin.tooltip"))
        return
      }

      if (Tabs && typeof Tabs.Open === "function") {
        Tabs.Open({
          server: session.serverId,
          sessionId: session.id,
          directory: session.directory,
          focus: true,
        })
      }
      const text = I18n.T("todos.origin.draft", { tool: origin.toolID, message: origin.messageID })
      if (Composer && typeof Composer.Active === "function" && Composer.Active()) {
        if (typeof Composer.SetText === "function") Composer.SetText(text)
        if (typeof Composer.Focus === "function") Composer.Focus()
        Toast.Success(I18n.T("todos.origin"), I18n.T("todos.origin.drafted"))
        return
      }
      if (System && typeof System.CopyText === "function") System.CopyText(text)
      Toast.Success(I18n.T("todos.origin"), I18n.T("todos.origin.copied"))
    } catch (error) {
      Toast.Error(I18n.T("todos.error"), error && error.message ? error.message : String(error))
    }
  }

  function focusTodo(sessionId, todoIndex) {
    const session = getSession(sessionId)
    if (!session) {
      Toast.Error(I18n.T("todos.error"), I18n.T("todos.noSession"))
      return
    }
    filters.set(sessionId, "all")
    focused.set(sessionId, todoIndex)
    openPanel(sessionId)
    redraw()
  }

  function buildHeader(view, session, entry, progress) {
    const countText = I18n.T("todos.count", { done: progress.done, total: progress.total })
    return ui.row(
      { key: "header", w: "full", align: "center", gap: 6 },
      [
        ui.text(I18n.T("todos.title"), {
          key: "title",
          size: 13,
          weight: "semibold",
          lineHeight: 18,
          color: "text-strong",
          grow: 1,
          truncate: true,
        }),
        ui.pill({
          key: "count",
          text: countText,
          tone: progress.total > 0 && progress.done === progress.total ? "success" : undefined,
        }),
        ui.iconButton({
          key: "refresh",
          icon: "refresh",
          variant: "ghost",
          size: "small",
          label: I18n.T("todos.refresh"),
          help: I18n.T("todos.refresh"),
          disabled: entry.loading,
          loading: entry.loading,
          onPress: view.Handler(() => refresh(session.id, true)),
        }),
      ],
    )
  }

  function buildProgress(progress) {
    return ui.box(
      {
        key: "progress",
        w: "full",
        h: 4,
        radius: 2,
        fill: "surface-3",
        clip: true,
        role: "status",
        label: I18n.T("todos.progress"),
        help: I18n.T("todos.progressValue", {
          done: progress.done,
          total: progress.total,
          percent: progress.percent,
        }),
      },
      [
        ui.box({
          key: "progress-fill",
          w: `${progress.percent}%`,
          h: 4,
          radius: 2,
          fill: progress.percent >= 100 ? "status-success" : "accent",
        }),
      ],
    )
  }

  function buildFilters(view, session, counts) {
    const active = getFilter(session.id)
    return ui.row(
      { key: "filters", w: "full", gap: 4, wrap: true, align: "center" },
      FILTERS.map((filter) =>
        ui.pill({
          key: `filter-${filter}`,
          text: `${I18n.T("todos.filter." + filter)} ${counts[filter]}`,
          pressed: active === filter,
          onPress: view.Handler(() => {
            setFilter(session.id, filter)
            redraw()
          }),
        }),
      ),
    )
  }

  function renderRow(view, session, item, index) {
    const todo = item.todo
    const origin = item.origin
    const finished = todos.todoFinished(todo)
    const parts = todos.splitContent(todo.content)
    const isExpanded = expanded.has(expandKey(session, item.index))
    const checkLabel = I18n.T(finished ? "todos.uncheck" : "todos.checkbox", { content: clip(parts.title) })
    const isFocused = focused.get(session.id) === item.index
    return ui.row(
      {
        key: `row-${index}`,
        w: "full",
        minH: 32,
        py: 2,
        px: 4,
        gap: 6,
        align: "center",
        radius: 6,
        hover: "surface-hover",
        press: "surface-press",
        selected: isFocused,
        role: "listitem",
      },
      [
        ui.switch({
          key: "check",
          checked: finished,
          label: checkLabel,
          onChange: view.Handler(() => toggle(session.id, todo)),
        }),
        ui.pill({
          key: "status",
          text: I18n.T("todos.status." + todo.status),
          tone: STATUS_TONE[todo.status] || "warning",
          help: I18n.T("todos.cycle"),
          onPress: view.Handler(() => cycle(session.id, todo)),
        }),
        ui.col({ key: "content", grow: 1, gap: 1 }, [
          ui.text(parts.title, {
            key: "title",
            size: 13,
            lineHeight: 18,
            weight: "medium",
            color: finished ? "text-muted" : "text-base",
            truncate: true,
            help: todo.content,
          }),
          ...(parts.description
            ? [
                ui.text(parts.description, {
                  key: "description",
                  size: 12,
                  lineHeight: 16,
                  color: "text-muted",
                  wrap: true,
                  ...(isExpanded ? {} : { maxLines: 2, fadeOut: true }),
                }),
              ]
            : []),
        ]),
        ...(parts.description
          ? [
              ui.iconButton({
                key: "expand",
                icon: isExpanded ? "chevron-down" : "chevron-right",
                variant: "ghost",
                size: "small",
                label: I18n.T(isExpanded ? "todos.description.collapse" : "todos.description.expand"),
                help: I18n.T(isExpanded ? "todos.description.collapse" : "todos.description.expand"),
                onPress: view.Handler(() => toggleExpand(session, item.index)),
              }),
            ]
          : []),
        ui.iconButton({
          key: "origin",
          icon: "origin",
          variant: "ghost",
          size: "small",
          label: I18n.T("todos.origin"),
          help: I18n.T("todos.origin.tooltip"),
          disabled: !origin,
          onPress: view.Handler(() => {
            task.spawn(() => goToOrigin(session, origin))
          }),
        }),
      ],
    )
  }

  function buildEmpty(view, session, filtered) {
    if (filtered) {
      return ui.col(
        { key: "empty-filtered", w: "full", grow: 1, center: true, gap: 8, pad: 16 },
        [
          ui.icon("task", { key: "icon", size: 24, color: "icon-weaker" }),
          ui.text(I18n.T("todos.filteredEmpty"), {
            key: "text",
            size: 13,
            color: "text-muted",
            textAlign: "center",
            wrap: true,
          }),
          ui.button({
            key: "clear",
            text: I18n.T("todos.clearFilter"),
            variant: "outline",
            size: "small",
            onPress: view.Handler(() => {
              setFilter(session.id, "all")
              redraw()
            }),
          }),
        ],
      )
    }
    return ui.col(
      { key: "empty", w: "full", grow: 1, center: true, gap: 6, pad: 16 },
      [
        ui.icon("task", { key: "icon", size: 28, color: "icon-weaker" }),
        ui.text(I18n.T("todos.empty"), {
          key: "text",
          size: 13,
          weight: "medium",
          color: "text-base",
          textAlign: "center",
        }),
        ui.text(I18n.T("todos.emptyHint"), {
          key: "hint",
          size: 12,
          lineHeight: 17,
          color: "text-muted",
          textAlign: "center",
          wrap: true,
        }),
      ],
    )
  }

  function buildList(view, session, snapshot, activeFilter, counts, rev) {
    const filtered = []
    for (let index = 0; index < snapshot.todos.length; index += 1) {
      const todo = snapshot.todos[index]
      if (activeFilter !== "all" && todo.status !== activeFilter) continue
      filtered.push({ todo, origin: snapshot.origins[index], index })
    }
    if (filtered.length === 0) return buildEmpty(session, snapshot.todos.length > 0)

    const serverKey = session.serverId || ""
    const scrollKey = `${ctx.id}:${PANEL_ID}:${serverKey}:${session.id}`
    const restoreKey = `${serverKey}:${session.id}:${activeFilter}`
    let restoreIndex
    if (!restored.has(restoreKey)) {
      restored.add(restoreKey)
      const offset = Layout.ScrollGet(scrollKey)
      if (typeof offset === "number" && offset > 0) {
        restoreIndex = Math.max(0, Math.min(filtered.length - 1, Math.floor(offset / ROW_HEIGHT)))
      }
    }
    const focusIndex = focused.get(session.id)
    const focusPosition =
      typeof focusIndex === "number" ? filtered.findIndex((item) => item.index === focusIndex) : -1
    const scrollToIndex = focusPosition >= 0 ? focusPosition : restoreIndex

    return ui.virtualList({
      key: "list",
      w: "full",
      grow: 1,
      count: filtered.length,
      estimatedRowHeight: ROW_HEIGHT,
      version: `${rev}:${expandSeq}:${session.id}:${activeFilter}:${filtered.length}:${focusPosition}`,
      rowKey: (index) => `${serverKey}:${session.id}:${activeFilter}:${index}`,
      gap: 2,
      scrollToIndex,
      renderRow: (index) => renderRow(view, session, filtered[index], index),
      onScroll: view.Handler((event) => {
        if (event && typeof event.y === "number") Layout.ScrollSet(scrollKey, event.y)
      }),
    })
  }

  function buildPanel(view, props, session, entry) {
    if (!session) {
      return ui.col(
        { key: "no-session", w: "full", h: "full", center: true, gap: 8, pad: 16, fill: "bg-base" },
        [
          ui.icon("task", { key: "icon", size: 24, color: "icon-weaker" }),
          ui.text(I18n.T("todos.noSession"), {
            key: "text",
            size: 13,
            color: "text-muted",
            textAlign: "center",
            wrap: true,
          }),
        ],
      )
    }

    const snapshot = entry && entry.snapshot ? entry.snapshot : { todos: [], origins: [] }
    const progress = todos.progress(snapshot.todos)
    const counts = todos.todoCounts(snapshot.todos)
    const activeFilter = getFilter(session.id)

    let body
    if (!entry || entry.status === "loading" || (entry.status === "idle" && !entry.snapshot)) {
      body = ui.col(
        { key: "loading", w: "full", grow: 1, center: true, gap: 8, pad: 16 },
        [
          ui.loader({ key: "loader", size: 16 }),
          ui.text(I18n.T("todos.loading"), { key: "text", size: 12, color: "text-muted" }),
        ],
      )
    } else if (entry.status === "error" && !entry.snapshot) {
      body = ui.col(
        { key: "error", w: "full", grow: 1, center: true, gap: 8, pad: 16 },
        [
          ui.icon("task", { key: "icon", size: 24, color: "icon-weaker" }),
          ui.text(`${I18n.T("todos.error")}: ${entry.error || ""}`, {
            key: "text",
            size: 12,
            lineHeight: 17,
            color: "status-danger",
            textAlign: "center",
            wrap: true,
          }),
          ui.button({
            key: "retry",
            text: I18n.T("todos.refresh"),
            variant: "outline",
            size: "small",
            onPress: view.Handler(() => refresh(session.id, true)),
          }),
        ],
      )
    } else if (snapshot.todos.length === 0) {
      body = buildEmpty(view, session, false)
    } else {
      body = buildList(view, session, snapshot, activeFilter, counts, entry ? entry.rev : 0)
    }

    return ui.col(
      {
        key: "root",
        w: "full",
        h: "full",
        pad: 10,
        gap: 8,
        fill: "bg-base",
        role: "region",
        label: I18n.T("todos.title"),
      },
      [
        buildHeader(view, session, entry || { loading: false }, progress),
        buildProgress(progress),
        buildFilters(view, session, counts),
        body,
      ],
    )
  }

  ctx.AddPanel({
    id: PANEL_ID,
    title: I18n.T("todos.tab"),
    description: I18n.T("todos.title"),
    icon: "task",
    order: 40,
    width: 300,
    launcher: false,
    fallback: true,
    mobile: { title: I18n.T("todos.tab"), order: 50, kind: "menu", icon: "task" },
    render: (view, props) => {
      const session = getSession(props.sessionId)
      const entry = session ? ensure(props.sessionId, session) : null
      const filter = session ? getFilter(session.id) : "all"
      const focus = focused.get(props.sessionId)
      const version = `${entry ? entry.rev : 0}:${props.sessionId}:${filter}:${
        focus == null ? "" : focus
      }:${expandSeq}:${localeId()}`
      return view.Memo("panel", version, () => buildPanel(view, props, session, entry))
    },
  })

  ctx.AddMenuItem({
    menu: "session.panel",
    id: "open",
    title: I18n.T("todos.openPanel"),
    order: 20,
    icon: "task",
    opened: (sessionId) => Layout.PanelState(PANEL_ID, sessionId) !== "closed",
    run: (target) => {
      const id = typeof target === "string" && target ? target : (Sessions.Routed() && Sessions.Routed().id) || ""
      openPanel(id)
    },
  })

  ctx.AddSlot({
    id: "tasks-panel-end",
    at: "session.panel.end",
    order: 20,
    render: (view, props) => {
      const sessionId = props.sessionId
      if (!sessionId) return null
      const open = Layout.PanelState(PANEL_ID, sessionId) !== "closed"
      return ui.iconButton({
        key: "tasks-panel-button",
        icon: "task",
        variant: "ghost",
        size: "small",
        label: I18n.T("todos.openPanel"),
        help: I18n.T("todos.openPanel"),
        pressed: open,
        onPress: view.Handler(() => openPanel(sessionId)),
      })
    },
  })

  ctx.AddSlot({
    id: "tasks-location-menu",
    at: "session.location.menu",
    order: 20,
    render: (view, props) => {
      const sessionId = props.sessionId
      if (!sessionId) return null
      const session = getSession(sessionId)
      const entry = session ? ensure(sessionId, session) : null
      const todosList = entry && entry.snapshot ? entry.snapshot.todos : []
      const stats = todos.progress(todosList)
      return ui.row(
        {
          key: "tasks-location-row",
          w: "full",
          minH: 28,
          px: 10,
          py: 6,
          gap: 8,
          align: "center",
          radius: 6,
          role: "button",
          hover: "surface-hover",
          press: "surface-press",
          cursor: "pointer",
          onPress: view.Handler(() => openPanel(sessionId)),
        },
        [
          ui.icon("task", { key: "icon", size: 14, color: "icon-weak" }),
          ui.text(I18n.T("todos.location", { done: stats.done, total: stats.total }), {
            key: "text",
            size: 13,
            color: "text-base",
            grow: 1,
            truncate: true,
          }),
        ],
      )
    },
  })

  ctx.AddComposerPill({
    id: "todos",
    order: 30,
    show: (props) => {
      const session = getSession(props.sessionId)
      if (!session) return null
      const entry = ensure(props.sessionId, session)
      const snapshot = entry && entry.snapshot
      if (!snapshot || snapshot.todos.length === 0) return null
      const stats = todos.progress(snapshot.todos)
      const next = todos.currentTodo(snapshot.todos)
      const nextIndex = next ? snapshot.todos.indexOf(next) : -1
      const rows = []
      if (next && nextIndex >= 0) {
        rows.push({
          id: "focus",
          label: I18n.T("todos.focus", { content: clip(todos.splitContent(next.content).title) }),
          icon: "origin",
          run: () => focusTodo(session.id, nextIndex),
        })
      }
      rows.push({
        id: "open",
        label: I18n.T("todos.openPanel"),
        icon: "task",
        run: () => openPanel(session.id),
      })
      return {
        label: I18n.T("todos.location", { done: stats.done, total: stats.total }),
        icon: "task",
        tone: stats.total > 0 && stats.done === stats.total ? "success" : "accent",
        title: I18n.T("todos.title"),
        rows,
      }
    },
    run: (props) => openPanel(props.sessionId),
  })

  ctx.AddCommand({
    id: "open",
    title: I18n.T("todos.command.open"),
    group: I18n.T("todos.tab"),
    order: 10,
    requiresSession: true,
    run: () => {
      const session = Sessions.Routed()
      if (session) openPanel(session.id)
    },
  })

  ctx.AddCommand({
    id: "refresh",
    title: I18n.T("todos.command.refresh"),
    group: I18n.T("todos.tab"),
    order: 20,
    requiresSession: true,
    run: () => {
      const session = Sessions.Routed()
      if (session) refresh(session.id, true)
    },
  })

  ctx.AddCommand({
    id: "done",
    title: I18n.T("todos.command.done"),
    group: I18n.T("todos.tab"),
    order: 30,
    requiresSession: true,
    run: () => {
      const session = Sessions.Routed()
      if (!session) return
      const entry = ensure(session.id, session)
      const snapshot = entry && entry.snapshot
      const list = snapshot ? snapshot.todos : []
      const next = todos.currentTodo(list)
      if (!next) {
        Toast.Info(I18n.T("todos.title"), I18n.T("todos.none"))
        return
      }
      task.spawn(() => instruct(session.id, next.content, "completed"))
    },
  })
})
