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

export type TodoProgress = {
  done: number
  total: number
  percent: number
}

export type TodoTone = "pending" | "progress" | "done" | "cancelled"

const statuses = new Set<unknown>(["pending", "in_progress", "completed", "cancelled"])

// The experimental `todowrite` tool keeps no server state: the current list is the input of the latest completed call
// before the revert boundary. Adapted from the app's own session/composer/todos.ts.
export function sessionTodos(messages: readonly SessionMessageInfo[], boundary?: string): Todo[] {
  const end = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  const input = messages
    .slice(0, end === -1 ? messages.length : end)
    .flatMap((message) => (message.type === "assistant" ? message.content : []))
    .findLast((item) => item.type === "tool" && item.name === "todowrite" && item.state.status === "completed")
  const todos = input?.type === "tool" && input.state.status === "completed" ? input.state.input.todos : undefined

  if (!Array.isArray(todos)) return []

  return todos.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null || !("content" in item) || typeof item.content !== "string") return []
    if (!item.content) return []
    const status = "status" in item && statuses.has(item.status) ? (item.status as TodoStatus) : "pending"

    return [{ content: item.content, status }]
  })
}

/** Origins aligned by index with `sessionTodos(messages, boundary)`. */
export function originOf(messages: readonly SessionMessageInfo[], boundary?: string): TodoOrigin[] {
  const end = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  const window = messages.slice(0, end === -1 ? messages.length : end)

  for (let i = window.length - 1; i >= 0; i--) {
    const message = window[i]
    if (message.type !== "assistant") continue
    for (let j = message.content.length - 1; j >= 0; j--) {
      const part = message.content[j]
      if (part.type !== "tool" || part.name !== "todowrite" || part.state.status !== "completed") continue
      const todos = part.state.input.todos
      if (!Array.isArray(todos)) return []

      return todos.flatMap((item: unknown): TodoOrigin[] => {
        if (typeof item !== "object" || item === null || !("content" in item) || typeof item.content !== "string") return []
        if (!item.content) return []
        return [
          {
            toolID: part.id,
            messageID: message.id,
            created: part.time.created,
            content: item.content,
          },
        ]
      })
    }
  }
  return []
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
