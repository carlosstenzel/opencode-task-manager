#!/usr/bin/env node
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

const [tag, explicitVersion] = process.argv.slice(2)
const version =
  explicitVersion ??
  JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf-8")).version

if (!stableVersion.test(version)) {
  console.error(`Version "${version}" is not a stable semantic version (expected MAJOR.MINOR.PATCH).`)
  process.exitCode = 1
} else if (tag !== `v${version}`) {
  console.error(`Tag "${tag}" does not match version "${version}" (expected "v${version}").`)
  process.exitCode = 1
} else {
  console.log(`Tag "${tag}" matches stable version "${version}".`)
}