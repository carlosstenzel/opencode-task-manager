import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const ciPath = fileURLToPath(new URL("../.github/workflows/ci.yml", import.meta.url))
const releasePath = fileURLToPath(new URL("../.github/workflows/release.yml", import.meta.url))

function readWorkflow(path: string) {
  return readFileSync(path, "utf-8")
}

test("CI installs dependencies and runs every verification gate", () => {
  const ci = readWorkflow(ciPath)
  const commands = ["npm ci", "npm run typecheck", "npm test", "npm pack --dry-run"]

  for (const command of commands) {
    assert.ok(ci.includes(command), `CI workflow must run ${command}`)
  }
  assert.equal(ci.includes("npm run build"), false, "CI no longer needs a GUI bundle build")
})

test("release uses OIDC to publish npm and GitHub releases", () => {
  const release = readWorkflow(releasePath)
  const required = ["id-token: write", "registry-url", "npm publish --access public", "gh release create"]

  for (const value of required) {
    assert.ok(release.includes(value), `release workflow must contain ${value}`)
  }
  assert.equal(release.includes("npm run build"), false, "release no longer needs a GUI bundle build")
})

test("release does not configure an npm auth token", () => {
  const release = readWorkflow(releasePath)

  assert.equal(release.includes("NODE_AUTH_TOKEN"), false)
})

test("release validates the tag before publishing to npm", () => {
  const release = readWorkflow(releasePath)
  const validation = 'node scripts/verify-release-tag.mjs "$GITHUB_REF_NAME"'
  const publish = "npm publish"
  const validationIndex = release.indexOf(validation)
  const publishIndex = release.indexOf(publish)

  assert.notEqual(validationIndex, -1, "release workflow must validate the tag")
  assert.notEqual(publishIndex, -1, "release workflow must publish to npm")
  assert.ok(validationIndex < publishIndex, "tag validation must run before npm publish")
})
