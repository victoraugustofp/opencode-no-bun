#!/usr/bin/env node

/**
 * Note: This build script creates bundled examples using esbuild.
 * The original Bun version could create standalone executables using Bun.build({ compile: ... }).
 * For standalone executable compilation, you would need to use Bun or pkg/nexe for Node.js.
 */

import { mkdirSync, readFileSync } from "fs"
import { join, dirname } from "path"
import { fileURLToPath } from "url"
import * as esbuild from "esbuild"

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = join(__dirname, "..", "..")
const examplesDir = join(rootDir, "src", "examples")

// Supported platforms and architectures
const targets = [
  { platform: "darwin", arch: "x64" },
  { platform: "darwin", arch: "arm64" },
  { platform: "linux", arch: "x64" },
  { platform: "windows", arch: "x64" },
]

// Ensure dist directory exists
const distDir = join(examplesDir, "dist")
mkdirSync(distDir, { recursive: true })

// Get version from package.json
const packageJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf-8"))
const version = packageJson.version

console.log(`Building examples for all platforms...`)
console.log(`Output directory: ${distDir}`)
console.log()

let successCount = 0
let failCount = 0

for (const { platform: targetPlatform, arch: targetArch } of targets) {
  const outDir = join(distDir, `${targetPlatform}-${targetArch}`)
  mkdirSync(outDir, { recursive: true })

  console.log(`Building for ${targetPlatform}-${targetArch}...`)

  try {
    await esbuild.build({
      entryPoints: [join(examplesDir, "index.ts")],
      bundle: true,
      format: "esm",
      platform: "node",
      outfile: join(outDir, "index.js"),
      sourcemap: true,
      tsconfig: join(rootDir, "tsconfig.json"),
      define: {
        OPENCODE_VERSION: `'${version}'`,
        OPENCODE_CHANNEL: `'dev'`,
      },
      external: [
        "@opentui/core",
        "web-tree-sitter",
        "yoga-layout",
        "jimp",
        "diff",
        "three",
        "planck",
        "@dimforge/rapier2d-simd-compat",
      ],
    })

    console.log(`  Successfully built: ${join(outDir, "index.js")}`)
    successCount++
  } catch (error) {
    console.error(`  Build error for ${targetPlatform}-${targetArch}:`, error)
    failCount++
  }

  console.log()
}

console.log("=".repeat(60))
console.log(`Build complete: ${successCount} succeeded, ${failCount} failed`)
console.log(`Output directory: ${distDir}`)
console.log()
console.log("Note: These are bundled JS files, not standalone executables.")
console.log("To run: node dist/<platform>-<arch>/index.js")

if (failCount > 0) {
  process.exit(1)
}
