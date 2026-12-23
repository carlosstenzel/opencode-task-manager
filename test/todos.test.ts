import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { currentTodo, originOf, progress, sessionSnapshot, sessionTodos, splitContent, todoCounts, todoFinished, statusLabel, tone } = require("../gui/todos.js")

function tool(id: string, todos: unknown, status = "completed") {
  return {
    type: "tool",
    id,
    name: "todowrite",
    state: { status, input: { todos } },
    time: { created: 1 },
  }
}

function assistant(id: string, ...content: unknown[]) {
  return { id, type: "assistant", content }
}

function user(id: string) {
  return { id, type: "user" }
}

test("sessionTodos uses the latest completed todowrite", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), assistant("m2", tool("t2", [{ content: "new", status: "completed" }]))]
  assert.deepEqual(sessionTodos(messages), [{ content: "new", status: "completed" }])
  assert.deepEqual(originOf(messages).map((origin: { toolID: string }) => origin.toolID), ["t2"])
})

test("sessionTodos ignores a later incomplete call", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "keep", status: "pending" }])), assistant("m2", tool("t2", [{ content: "ignore" }], "running"))]
  assert.deepEqual(sessionTodos(messages), [{ content: "keep", status: "pending" }])
  assert.deepEqual(originOf(messages).map((origin: { toolID: string }) => origin.toolID), ["t1"])
})

test("sessionTodos does not fall back when the latest completed input is malformed", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), assistant("m2", tool("t2", { invalid: true }))]
  assert.deepEqual(sessionTodos(messages), [])
  assert.deepEqual(originOf(messages), [])
})

test("sessionTodos stops before a found revert boundary", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), user("cut"), assistant("m2", tool("t2", [{ content: "new", status: "pending" }]))]
  assert.deepEqual(sessionTodos(messages, "cut"), [{ content: "old", status: "pending" }])
})

test("sessionTodos treats an absent revert boundary as the full list", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "only", status: "pending" }]))]
  assert.deepEqual(sessionTodos(messages, "missing"), [{ content: "only", status: "pending" }])
})

test("todos and origins apply identical validation and status fallback", () => {
  const input = [null, { content: "" }, { content: 42 }, { content: "pending" }, { content: "odd", status: "blocked" }, { content: "done", status: "completed" }]
  const messages = [assistant("m1", tool("t1", input))]
  const todos = sessionTodos(messages)
  assert.deepEqual(todos, [{ content: "pending", status: "pending" }, { content: "odd", status: "pending" }, { content: "done", status: "completed" }])
  assert.deepEqual(originOf(messages).map((origin: { content: string }) => origin.content), todos.map((todo: { content: string }) => todo.content))
  assert.deepEqual(originOf(messages)[0], { toolID: "t1", messageID: "m1", created: 1, content: "pending" })
})

test("progress counts completed and cancelled items and rounds percentages", () => {
  assert.deepEqual(progress([]), { done: 0, total: 0, percent: 0 })
  assert.deepEqual(progress([{ content: "a", status: "completed" }, { content: "b", status: "cancelled" }, { content: "c", status: "pending" }]), { done: 2, total: 3, percent: 67 })
})

test("currentTodo follows in-progress, pending, then last completed", () => {
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }])?.content, "b")
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "pending" }])?.content, "b")
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "completed" }])?.content, "b")
})

test("sessionSnapshot returns todos and origins from the same tool call", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "same", status: "pending" }, { content: "same", status: "completed" }]))]
  const snapshot = sessionSnapshot(messages)
  assert.deepEqual(snapshot.todos, [{ content: "same", status: "pending" }, { content: "same", status: "completed" }])
  assert.deepEqual(snapshot.origins.map((origin: { content: string }) => origin.content), ["same", "same"])
  assert.notEqual(snapshot.todos[0], snapshot.todos[1])
  assert.equal(snapshot.todos.indexOf(snapshot.todos[0]!), 0)
  assert.equal(snapshot.todos.indexOf(snapshot.todos[1]!), 1)
})

test("sessionTodos and originOf delegate to identical snapshot data", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "a" }, null, { content: "b", status: "cancelled" }]))]
  const snapshot = sessionSnapshot(messages)
  assert.deepEqual(sessionTodos(messages), snapshot.todos)
  assert.deepEqual(originOf(messages), snapshot.origins)
  assert.deepEqual(snapshot.origins.map((origin: { content: string }) => origin.content), snapshot.todos.map((todo: { content: string }) => todo.content))
})

test("todoCounts counts every filter", () => {
  assert.deepEqual(todoCounts([]), { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0 })
  assert.deepEqual(todoCounts([{ content: "a", status: "pending" }, { content: "b", status: "in_progress" }, { content: "c", status: "completed" }, { content: "d", status: "cancelled" }, { content: "e", status: "pending" }]), { all: 5, pending: 2, in_progress: 1, completed: 1, cancelled: 1 })
})

test("status helpers map every status consistently", () => {
  assert.equal(statusLabel("pending"), "Pending")
  assert.equal(statusLabel("in_progress"), "In progress")
  assert.equal(statusLabel("completed", { completed: "Feito" }), "Feito")
  assert.equal(tone("in_progress"), "progress")
  assert.equal(tone("completed"), "done")
  assert.equal(tone("cancelled"), "cancelled")
  assert.equal(todoFinished({ content: "a", status: "completed" }), true)
  assert.equal(todoFinished({ content: "a", status: "cancelled" }), true)
  assert.equal(todoFinished({ content: "a", status: "pending" }), false)
})

test("splitContent separates a Jira-style title from the description", () => {
  assert.deepEqual(splitContent("Fix login"), { title: "Fix login", description: "" })
  assert.deepEqual(splitContent("Fix login\n\nUsers cannot log in.\nCheck the token refresh."), {
    title: "Fix login",
    description: "Users cannot log in.\nCheck the token refresh.",
  })
})

test("splitContent normalizes whitespace, CRLF and non-strings", () => {
  assert.deepEqual(splitContent("  Title  \r\n\r\n  Detail  \r\n"), { title: "Title", description: "Detail" })
  assert.deepEqual(splitContent(""), { title: "", description: "" })
  assert.deepEqual(splitContent(null), { title: "", description: "" })
  assert.deepEqual(splitContent(42), { title: "", description: "" })
})
