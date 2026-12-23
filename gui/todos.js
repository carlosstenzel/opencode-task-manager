// Pure todo derivation for the Task Manager GUI plugin.
// Todos are not plugin state: they come from the latest completed `todowrite` tool call
// in the session's messages, stopping before a revert boundary.

const STATUSES = new Set(["pending", "in_progress", "completed", "cancelled"]);

function snapshotForPart(part, message) {
  const input = part && part.state && part.state.input;
  const items = input && input.todos;
  if (!Array.isArray(items)) {
    return { todos: [], origins: [] };
  }

  const todos = [];
  const origins = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.content !== "string" || item.content.length === 0) continue;
    const status = typeof item.status === "string" && STATUSES.has(item.status) ? item.status : "pending";
    todos.push({ content: item.content, status });
    origins.push({
      toolID: part.id,
      messageID: message.id,
      created: part.time ? part.time.created : undefined,
      content: item.content,
    });
  }
  return { todos, origins };
}

// Returns the snapshot of the first completed todowrite found while scanning `messages`
// from newest to oldest, or null when there is none. `messages` must be chronological
// (oldest first), as returned by `sessionSnapshot`.
function findTodoSnapshot(messages) {
  if (!Array.isArray(messages)) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || message.type !== "assistant" || !Array.isArray(message.content)) continue;
    for (let j = message.content.length - 1; j >= 0; j--) {
      const part = message.content[j];
      if (!part || part.type !== "tool" || part.name !== "todowrite") continue;
      if (!part.state || part.state.status !== "completed") continue;
      return snapshotForPart(part, message);
    }
  }
  return null;
}

// `messages` is chronological (oldest first), as returned by the old session API.
function sessionSnapshot(messages, boundary) {
  if (!Array.isArray(messages)) return { todos: [], origins: [] };
  let end = messages.length;
  if (boundary !== undefined && boundary !== null) {
    const index = messages.findIndex((message) => message && message.id === boundary);
    if (index !== -1) end = index;
  }
  const snapshot = findTodoSnapshot(messages.slice(0, end));
  return snapshot || { todos: [], origins: [] };
}

function sessionTodos(messages, boundary) {
  return sessionSnapshot(messages, boundary).todos;
}

function originOf(messages, boundary) {
  return sessionSnapshot(messages, boundary).origins;
}

function todoCounts(todos) {
  const counts = { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0 };
  for (const todo of todos || []) {
    counts.all++;
    if (todo && STATUSES.has(todo.status)) counts[todo.status]++;
  }
  return counts;
}

function progress(todos) {
  const list = todos || [];
  const total = list.length;
  let done = 0;
  for (const todo of list) {
    if (todo && (todo.status === "completed" || todo.status === "cancelled")) done++;
  }
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

const DEFAULT_LABELS = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

function statusLabel(status, translated) {
  if (translated && typeof translated[status] === "string") return translated[status];
  return DEFAULT_LABELS[status] || status;
}

function tone(status) {
  if (status === "in_progress") return "progress";
  if (status === "completed") return "done";
  if (status === "cancelled") return "cancelled";
  return "pending";
}

function todoFinished(todo) {
  return Boolean(todo && (todo.status === "completed" || todo.status === "cancelled"));
}

// A todo's content can be a Jira-style ticket: the first line is the title,
// the remaining lines are the description.
function splitContent(content) {
  const value = typeof content === "string" ? content.replace(/\r\n?/g, "\n").trim() : "";
  const newline = value.indexOf("\n");
  if (newline === -1) return { title: value, description: "" };
  return {
    title: value.slice(0, newline).trim(),
    description: value.slice(newline + 1).trim(),
  };
}

function currentTodo(todos) {
  const list = todos || [];
  const inProgress = list.find((todo) => todo && todo.status === "in_progress");
  if (inProgress) return inProgress;
  const pending = list.find((todo) => todo && todo.status === "pending");
  if (pending) return pending;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i] && list[i].status === "completed") return list[i];
  }
  return list[0];
}

module.exports = {
  STATUSES,
  findTodoSnapshot,
  sessionSnapshot,
  sessionTodos,
  originOf,
  todoCounts,
  progress,
  statusLabel,
  tone,
  currentTodo,
  todoFinished,
  splitContent,
};
