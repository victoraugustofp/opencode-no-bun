#!/usr/bin/env node

/**
 * Build script for opencode - Node.js/esbuild version
 * 
 * Note: The original Bun version could create standalone executables using Bun.build({ compile: ... }).
 * This Node.js version creates bundled JS files that can be run with Node.js.
 * For standalone executables, you would need to use pkg, nexe, or similar tools.
 */

import solidPlugin from "../../opentui-solid/scripts/solid-plugin"
import path from "path"
import fs from "fs"
import { execSync } from "child_process"
import { fileURLToPath } from "url"
import * as esbuild from "esbuild"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dir = path.resolve(__dirname, "..")

process.chdir(dir)

// Read package.json
const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf-8"))

// Try to get Script info, fallback to package version
let version = pkg.version
let channel = "stable"
try {
  const scriptModule = await import("@opencode-ai/script")
  version = scriptModule.Script?.version || pkg.version
  channel = scriptModule.Script?.channel || "stable"
} catch {
  console.log("Using package.json version:", version)
}

const singleFlag = process.argv.includes("--single")
const baselineFlag = process.argv.includes("--baseline")

const allTargets: {
  os: string
  arch: "arm64" | "x64"
  abi?: "musl"
  avx2?: false
}[] = [
  { os: "linux", arch: "arm64" },
  { os: "linux", arch: "x64" },
  { os: "linux", arch: "x64", avx2: false },
  { os: "linux", arch: "arm64", abi: "musl" },
  { os: "linux", arch: "x64", abi: "musl" },
  { os: "linux", arch: "x64", abi: "musl", avx2: false },
  { os: "darwin", arch: "arm64" },
  { os: "darwin", arch: "x64" },
  { os: "darwin", arch: "x64", avx2: false },
  { os: "win32", arch: "x64" },
  { os: "win32", arch: "x64", avx2: false },
]

const targets = singleFlag
  ? allTargets.filter((item) => {
      if (item.os !== process.platform || item.arch !== process.arch) {
        return false
      }
      if (item.avx2 === false) {
        return baselineFlag
      }
      return true
    })
  : allTargets

// Clean dist directory
try {
  execSync("rm -rf dist", { cwd: dir, stdio: "inherit" })
} catch {
  // Ignore errors
}

const binaries: Record<string, string> = {}

for (const item of targets) {
  const name = [
    pkg.name,
    item.os === "win32" ? "windows" : item.os,
    item.arch,
    item.avx2 === false ? "baseline" : undefined,
    item.abi === undefined ? undefined : item.abi,
  ]
    .filter(Boolean)
    .join("-")
  
  console.log(`building ${name}`)
  
  const distDir = path.join(dir, "dist", name)
  const binDir = path.join(distDir, "bin")
  fs.mkdirSync(binDir, { recursive: true })

  // Find parser worker path
  let parserWorkerPath = ""
  const possiblePaths = [
    path.resolve(dir, "../../opentui-core/src/lib/tree-sitter/parser.worker.ts"),
    path.resolve(dir, "../opentui-core/src/lib/tree-sitter/parser.worker.ts"),
  ]
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      parserWorkerPath = p
      break
    }
  }

  const workerPath = "./src/cli/cmd/tui/worker.ts"

  try {
    await esbuild.build({
      entryPoints: ["./src/index.ts"],
      bundle: true,
      format: "esm",
      platform: "node",
      target: "node20",
      outfile: path.join(binDir, "opencode.js"),
      sourcemap: true,
      plugins: [solidPlugin],
      define: {
        OPENCODE_VERSION: `'${version}'`,
        OPENCODE_WORKER_PATH: `'${workerPath}'`,
        OPENCODE_CHANNEL: `'${channel}'`,
        OPENCODE_LIBC: item.os === "linux" ? `'${item.abi ?? "glibc"}'` : `''`,
        OTUI_TREE_SITTER_WORKER_PATH: `'${parserWorkerPath}'`,
      },
      external: [
        "node-pty",
        "@parcel/watcher",
        "web-tree-sitter",
        "tree-sitter-bash",
        "yoga-layout",
        "jimp",
        "@dimforge/rapier2d-simd-compat",
        "planck",
        "three",
        // Bun-specific modules
        "bun:ffi",
        "bun-ffi-structs",
        "bun:*",
        "bun-webgpu",
      ],
    })
    console.log(`  Built ${name} successfully`)
  } catch (error) {
    console.error(`  Failed to build ${name}:`, error)
    continue
  }

  // Write package.json for this target
  fs.writeFileSync(
    path.join(distDir, "package.json"),
    JSON.stringify(
      {
        name,
        version,
        type: "module",
        main: "bin/opencode.js",
        os: [item.os],
        cpu: [item.arch],
      },
      null,
      2
    )
  )
  
  binaries[name] = version
}

console.log("\nBuild complete!")
console.log("Built targets:", Object.keys(binaries))

export { binaries }
