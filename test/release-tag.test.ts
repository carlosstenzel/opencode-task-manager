import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("../scripts/verify-release-tag.mjs", import.meta.url))

function run(tag: string, version: string) {
  return spawnSync(process.execPath, [script, tag, version], { encoding: "utf-8" })
}

// v1.2.3 + 1.2.3 => status 0, stdout contains "matches"
test("accepts a matching stable tag", () => {
  const result = run("v1.2.3", "1.2.3")
  assert.equal(result.status, 0)
  assert.match(result.stdout, /matches/)
})

// v1.2.4 + 1.2.3 => status 1, stderr contains "does not match"
test("rejects a tag that does not match the version", () => {
  const result = run("v1.2.4", "1.2.3")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /does not match/)
})

// v1.2.3-beta.1 + 1.2.3-beta.1 => status 1, stderr contains "stable"
test("rejects a prerelease version as not stable", () => {
  const result = run("v1.2.3-beta.1", "1.2.3-beta.1")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /stable/)
})

// 1.2.3 + 1.2.3 => status 1, stderr contains "does not match"
test("rejects a tag without the v prefix", () => {
  const result = run("1.2.3", "1.2.3")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /does not match/)
})

// v1.2 + 1.2 => status 1, stderr contains "stable"
test("rejects a short version as not stable", () => {
  const result = run("v1.2", "1.2")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /stable/)
})

// v01.2.3 + 01.2.3 => status 1, stderr contains "stable"
test("rejects a zero-padded version as not stable", () => {
  const result = run("v01.2.3", "01.2.3")
  assert.equal(result.status, 1)
  assert.match(result.stderr, /stable/)
})