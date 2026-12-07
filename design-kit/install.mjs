#!/usr/bin/env node
// Node entry for the Path design profile installer. Same flags as install.sh.
//
//   node design-kit/install.mjs --dest ../other-app
//   curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.mjs | node --input-type=module
//
// A checkout runs the install.sh beside this file. A piped copy downloads that script, then runs it.

import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const args = process.argv.slice(2)

function scriptDir() {
  try {
    const url = import.meta.url
    if (!url || !url.startsWith("file:")) return null
    return path.dirname(fileURLToPath(url))
  } catch {
    return null
  }
}

function run(shPath) {
  const result = spawnSync("sh", [shPath, ...args], { stdio: "inherit" })
  process.exit(result.status === null ? 1 : result.status)
}

function argValue(name) {
  const eq = args.find((arg) => arg.startsWith(`--${name}=`))
  if (eq) return eq.slice(name.length + 3)
  const index = args.indexOf(`--${name}`)
  if (index !== -1 && args[index + 1] && !args[index + 1].startsWith("--")) return args[index + 1]
  return null
}

const dir = scriptDir()
const sibling = dir ? path.join(dir, "install.sh") : null
if (sibling && existsSync(sibling)) run(sibling)

const ref = argValue("ref") || process.env.PATH_DESIGN_REF || "main"
const base = (argValue("base") || process.env.PATH_DESIGN_BASE || `https://raw.githubusercontent.com/conconthecoder/path/${ref}/design-kit`).replace(/\/$/, "")
const url = `${base}/install.sh`
const response = await fetch(url)
if (!response.ok) {
  console.error(`Could not download ${url} (${response.status})`)
  process.exit(1)
}
const temp = mkdtempSync(path.join(tmpdir(), "path-design-"))
const shPath = path.join(temp, "install.sh")
writeFileSync(shPath, await response.text(), { mode: 0o755 })
const result = spawnSync("sh", [shPath, ...args], { stdio: "inherit" })
rmSync(temp, { recursive: true, force: true })
process.exit(result.status === null ? 1 : result.status)
