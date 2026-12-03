import type { SessionMessageInfo } from "@opencode/client/promise"

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled"

export type Todo = {
  content: string
  status: TodoStatus
}

/** Where a todo came from: the latest completed native `todowrite` tool call. */
export type TodoOrigin = {
  toolID: string
  messageID: string
  created: number
  content: string
}

export type TodoFilter = "all" | TodoStatus

export type TodoCounts = Record<TodoFilter, number>

export type TodoSnapshot = { todos: Todo[]; origins: TodoOrigin[] }

export type TodoProgress = {
  done: number
  total: number
  percent: number
}

export type TodoTone = "pending" | "progress" | "done" | "cancelled"

const statuses = new Set<unknown>(["pending", "in_progress", "completed", "cancelled"])

/**
 * The experimental `todowrite` tool keeps no server state: the current list is the input of the latest completed call
 * before the revert boundary. Todos and origins are built in one pass so their indexes cannot diverge.
 */
export function sessionSnapshot(messages: readonly SessionMessageInfo[], boundary?: string): TodoSnapshot {
  const end = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  const window = messages.slice(0, end === -1 ? messages.length : end)

  for (let i = window.length - 1; i >= 0; i--) {
    const message = window[i]
    if (message.type !== "assistant") continue
    for (let j = message.content.length - 1; j >= 0; j--) {
      const part = message.content[j]
      if (part.type !== "tool" || part.name !== "todowrite" || part.state.status !== "completed") continue
      const items = part.state.input.todos
      if (!Array.isArray(items)) return { todos: [], origins: [] }

      const todos: Todo[] = []
      const origins: TodoOrigin[] = []
      for (const item of items as unknown[]) {
        if (typeof item !== "object" || item === null || !("content" in item) || typeof item.content !== "string") continue
        if (!item.content) continue
        const status = "status" in item && statuses.has(item.status) ? (item.status as TodoStatus) : "pending"

        todos.push({ content: item.content, status })
        origins.push({
          toolID: part.id,
          messageID: message.id,
          created: part.time.created,
          content: item.content,
        })
      }
      return { todos, origins }
    }
  }
  return { todos: [], origins: [] }
}

/** Compatibility wrapper returning `sessionSnapshot(messages, boundary).todos`. */
export function sessionTodos(messages: readonly SessionMessageInfo[], boundary?: string): Todo[] {
  return sessionSnapshot(messages, boundary).todos
}

/** Origins aligned by index with `sessionTodos(messages, boundary)`. */
export function originOf(messages: readonly SessionMessageInfo[], boundary?: string): TodoOrigin[] {
  return sessionSnapshot(messages, boundary).origins
}

export function todoCounts(todos: readonly Todo[]): TodoCounts {
  const counts: TodoCounts = { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0 }
  for (const todo of todos) {
    counts.all++
    counts[todo.status]++
  }
  return counts
}

/** Finished means completed or cancelled, matching the app's own `todoFinished`. */
export function progress(todos: readonly Todo[]): TodoProgress {
  const done = todos.filter((todo) => todo.status === "completed" || todo.status === "cancelled").length
  const total = todos.length
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

const labels: Record<TodoStatus, string> = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
}

export function statusLabel(status: TodoStatus, translated?: Record<TodoStatus, string>): string {
  return (translated ?? labels)[status] ?? status
}

export function tone(status: TodoStatus): TodoTone {
  switch (status) {
    case "in_progress":
      return "progress"
    case "completed":
      return "done"
    case "cancelled":
      return "cancelled"
    default:
      return "pending"
  }
}

/** The todo the agent is on: the one in progress, else the next pending one, else the last finished one. */
export function currentTodo(todos: readonly Todo[]) {
  return (
    todos.find((todo) => todo.status === "in_progress") ??
    todos.find((todo) => todo.status === "pending") ??
    todos.findLast((todo) => todo.status === "completed") ??
    todos[0]
  )
}

export const todoFinished = (todo: Todo) => todo.status === "completed" || todo.status === "cancelled"
