import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf-8")

const manifest = read("../gui/plugin.toml")
const init = read("../gui/init.js")
const todos = read("../gui/todos.js")
const packageJson = JSON.parse(read("../package.json"))
const en = JSON.parse(read("../gui/locales/en.json"))
const pt = JSON.parse(read("../gui/locales/pt.json"))

test("manifest targets the new desktop GUI plugin contract", () => {
  assert.match(manifest, /^id = "task-manager"$/m)
  assert.match(manifest, /^name = "Task Manager"$/m)
  assert.match(manifest, /^version = "0\.3\.0"$/m)
  assert.match(manifest, /^contract = "1\.21"$/m)
  assert.match(manifest, /^entry = "init\.js"$/m)
  assert.match(manifest, /^capabilities = \["server-write"\]$/m)
  assert.equal(packageJson.version, "0.3.0")
  assert.equal(packageJson.exports["./gui-experimental"], "./gui/plugin.toml")
  assert.ok(packageJson.files.includes("gui"))
})

test("GUI plugin is CommonJS and uses the new window API", () => {
  assert.match(init, /require\("@opencode\/plugin"\)/)
  assert.match(init, /require\("@opencode\/ui"\)/)
  assert.match(init, /plugin\.defineWindow\(/)
  assert.match(init, /module\.exports =/)
  assert.equal(/from\s+["']@opencode\/plugin\/gui["']/.test(init), false)
  assert.equal(/solid-js|@opencode\/plugin\/gui/.test(init), false)
  assert.equal(/\.css\b|style\.ts/.test(init), false)
})

test("plugin contributes the panel, menu, slots, pill and commands", () => {
  for (const method of ["AddPanel", "AddMenuItem", "AddSlot", "AddComposerPill", "AddCommand"]) {
    assert.ok(init.includes(`ctx.${method}(`), `missing ctx.${method}`)
  }
  assert.ok(init.includes('at: "session.panel.end"'))
  assert.ok(init.includes('at: "session.location.menu"'))
  assert.ok(init.includes('menu: "session.panel"'))
})

test("go-to-origin uses the timeline scroll API and a safe fallback", () => {
  assert.ok(init.includes("Timeline.ScrollToMessage("))
  assert.ok(init.includes("{ highlight: true }"))
  assert.ok(init.includes("System.CopyText("))
  assert.ok(init.includes("Composer.Active()"))
})

test("task updates go through the server prompt API with capability-backed requests", () => {
  assert.match(init, /Server\.RequestAsync\(\s*"POST"/)
  assert.ok(init.includes("/prompt"))
  assert.ok(manifest.includes('"server-write"'))
})

test("messages are read newest-first and reversed before chronological todo scanning", () => {
  assert.ok(init.includes("order=desc"))
  assert.ok(init.includes("todos.findTodoSnapshot(eligible.slice().reverse())"))
  assert.ok(init.includes("todos.findTodoSnapshot(desc.slice().reverse())"))
  assert.ok(todos.includes("for (let i = messages.length - 1; i >= 0; i--)"))
})

test("the task list is a virtual list with persisted scroll and focus restore", () => {
  assert.ok(init.includes("ui.virtualList("))
  assert.ok(init.includes("estimatedRowHeight: ROW_HEIGHT"))
  assert.ok(init.includes("Layout.ScrollGet(scrollKey)"))
  assert.ok(init.includes("Layout.ScrollSet(scrollKey, event.y)"))
  assert.ok(init.includes("scrollToIndex"))
  assert.ok(init.includes("focusPosition"))
  assert.ok(init.includes("item.index"))
})

test("the GUI uses semantic color tokens only", () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(init), false, "no hard-coded hex colors in the GUI")
  assert.ok(init.includes('fill: "bg-base"'))
  assert.ok(init.includes('color: "text-base"'))
  assert.ok(init.includes('hover: "surface-hover"'))
})

test("locale catalogs have the same keys and interpolate placeholders", () => {
  const enKeys = Object.keys(en).sort()
  const ptKeys = Object.keys(pt).sort()
  assert.deepEqual(ptKeys, enKeys)
  assert.ok(enKeys.length > 20)
  for (const key of enKeys) {
    assert.equal(typeof en[key], "string")
    assert.equal(typeof pt[key], "string")
    assert.ok(en[key].length > 0)
    assert.ok(pt[key].length > 0)
  }
  assert.ok(en["todos.count"].includes("{{done}}"))
  assert.ok(en["todos.prompt"].includes("{{content}}"))
  assert.ok(pt["todos.count"].includes("{{done}}"))
})

test("local icons are sanitized currentColor SVGs", () => {
  for (const icon of ["task", "refresh", "origin"]) {
    const path = `../gui/icons/${icon}.svg`
    assert.ok(existsSync(fileURLToPath(new URL(path, import.meta.url))), `missing ${path}`)
    const svg = read(path)
    assert.ok(svg.includes("<svg"))
    assert.ok(svg.includes("viewBox="))
    assert.ok(svg.includes("currentColor"))
    assert.equal(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(svg), false)
    assert.equal(/<script/i.test(svg), false)
  }
})
