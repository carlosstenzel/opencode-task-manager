import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

// The GUI cannot render in node:test (it needs the OpenCode desktop host), so
// these are source contracts, like test/workflows.test.ts: they pin the
// scrolling behavior the host cannot provide itself.
const guiPath = fileURLToPath(new URL("../src/gui.tsx", import.meta.url))
const gui = readFileSync(guiPath, "utf-8")

test("focusing a todo scrolls its row into view inside the list", () => {
  assert.ok(gui.includes("scrollIntoView"), "the focused row must be scrolled into view")
  assert.ok(gui.includes('block: "nearest"'), "scrolling must use the nearest block alignment so nearby rows stay put")
})

test("the list scroll offset is persisted per session through the host layout API", () => {
  assert.ok(gui.includes("layout.scroll.set"), "the list must save its scroll offset")
  assert.ok(gui.includes("layout.scroll.get"), "the list must restore its saved scroll offset")
  assert.ok(gui.includes("onScroll"), "scrolling must be captured from the list element")
  assert.ok(gui.includes("panelKey()"), "the offset must be stored under the panel key")
})
