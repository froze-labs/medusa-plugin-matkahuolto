import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

// The admin runs in the browser: server packages such as @medusajs/framework/utils break it, even
// when only imported for a value the admin never uses (the import stays as a side effect).
const ADMIN = resolve(__dirname, "..")
const SERVER_ONLY = /^@medusajs\/(framework(?!\/types$)|medusa|utils)/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec)
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    try {
      if (statSync(candidate).isFile()) return candidate
    } catch {
      // try the next one
    }
  }
  return null
}

/** Value imports (not `import type`) of a file. */
function valueImports(path: string): string[] {
  const source = readFileSync(path, "utf8")
  const specs: string[] = []
  for (const match of source.matchAll(/^\s*(import|export)\s+(type\s+)?[^"']*?from\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm)) {
    if (match[2]) continue
    specs.push(match[3] ?? match[4])
  }
  return specs
}

describe("admin bundle", () => {
  it("imports no server-only package, directly or through shared modules", () => {
    const seen = new Set<string>()
    const offenders: string[] = []
    const queue = sourceFiles(ADMIN)
    while (queue.length > 0) {
      const file = queue.pop()!
      if (seen.has(file)) continue
      seen.add(file)
      for (const spec of valueImports(file)) {
        if (spec.startsWith(".")) {
          const next = resolveImport(file, spec)
          if (next) queue.push(next)
        } else if (SERVER_ONLY.test(spec)) {
          offenders.push(`${file.replace(`${resolve(ADMIN, "..", "..")}/`, "")} imports ${spec}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
