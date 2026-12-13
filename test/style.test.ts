import { test } from "node:test"
import assert from "node:assert/strict"
import { css } from "../src/style.ts"

function rule(selector: string): string {
  const match = new RegExp(`^\\${selector} \\{([^}]*)\\}`, "m").exec(css)
  assert.ok(match, `missing CSS rule for ${selector}`)
  return match[1]!
}

test("root is bounded by the host panel height so its flex children can shrink", () => {
  const root = rule(".tm-root")
  assert.ok(root.includes("height: 100%"), "tm-root must fill the bounded panel height")
  assert.ok(root.includes("box-sizing: border-box"), "tm-root padding must count inside its height")
})

test("the task list is the panel's own vertical scroll region", () => {
  const list = rule(".tm-list")
  assert.ok(list.includes("flex: 1"), "tm-list must take the space left by header, progress and filters")
  assert.ok(list.includes("min-height: 0"), "tm-list must be allowed to shrink below its content height")
  assert.ok(list.includes("overflow-y: auto"), "tm-list must scroll vertically when tasks overflow")
  assert.ok(list.includes("scrollbar-gutter: stable"), "tm-list must reserve the scrollbar gutter so rows do not shift horizontally")
})
