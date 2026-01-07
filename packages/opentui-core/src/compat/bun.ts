/**
 * Bun Compatibility Layer for Node.js
 *
 * This module provides Node.js implementations of Bun-specific APIs,
 * allowing code written for Bun to run on Node.js with minimal changes.
 */

import { spawn, spawnSync, execSync } from "child_process"
import {
  readFileSync,
  writeFileSync,
  existsSync,
  statSync,
  mkdirSync,
  readdirSync,
} from "fs"
import { readFile, writeFile, stat, mkdir } from "fs/promises"
import { dirname, resolve, extname, join } from "path"
import { fileURLToPath } from "url"

// MIME type mapping for common file extensions
const mimeTypes: Record<string, string> = {
  ".txt": "text/plain",
  ".html": "text/html",
  ".htm": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".tar": "application/x-tar",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".ts": "application/typescript",
  ".tsx": "application/typescript",
  ".jsx": "application/javascript",
  ".md": "text/markdown",
  ".yaml": "application/x-yaml",
  ".yml": "application/x-yaml",
  ".toml": "application/toml",
  ".wasm": "application/wasm",
  ".scm": "text/plain",
}

function getMimeType(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  return mimeTypes[ext] || "application/octet-stream"
}

// BunFile interface
export interface BunFile {
  name: string
  size: number
  type: string
  exists(): Promise<boolean>
  text(): Promise<string>
  json(): Promise<any>
  arrayBuffer(): Promise<ArrayBuffer>
  bytes(): Promise<Uint8Array>
  stat(): Promise<{ size: number; mtime: Date }>
  write(data: string | Uint8Array | ArrayBuffer): Promise<number>
}

// SystemError interface for spawn errors
export interface SystemError extends Error {
  errno: number
  code: string
  path?: string
  syscall?: string
}

// Spawn options interface
export interface BunSpawnOptions {
  cwd?: string
  env?: Record<string, string>
  stdin?: "pipe" | "inherit" | "ignore" | null
  stdout?: "pipe" | "inherit" | "ignore" | null
  stderr?: "pipe" | "inherit" | "ignore" | null
}

// Spawn result interface
export interface BunSpawnResult {
  pid: number
  stdin: NodeJS.WritableStream | null
  stdout: NodeJS.ReadableStream | null
  stderr: NodeJS.ReadableStream | null
  exited: Promise<number>
  kill(signal?: number): void
}

// Create a BunFile-compatible object
function createBunFile(path: string): BunFile {
  let cachedSize: number | null = null
  let cachedExists: boolean | null = null

  const getStats = () => {
    if (cachedExists === null) {
      cachedExists = existsSync(path)
    }
    if (cachedExists && cachedSize === null) {
      try {
        cachedSize = statSync(path).size
      } catch {
        cachedSize = 0
      }
    }
    return { exists: cachedExists, size: cachedSize || 0 }
  }

  return {
    get name() {
      return path
    },
    get size() {
      return getStats().size
    },
    get type() {
      return getMimeType(path)
    },
    async exists() {
      return existsSync(path)
    },
    async text() {
      return readFile(path, "utf-8")
    },
    async json() {
      const content = await readFile(path, "utf-8")
      return JSON.parse(content)
    },
    async arrayBuffer() {
      const buffer = await readFile(path)
      return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    },
    async bytes() {
      const buffer = await readFile(path)
      return new Uint8Array(buffer)
    },
    async stat() {
      const stats = await stat(path)
      return { size: stats.size, mtime: stats.mtime }
    },
    async write(data: string | Uint8Array | ArrayBuffer) {
      const dir = dirname(path)
      if (!existsSync(dir)) {
        await mkdir(dir, { recursive: true })
      }
      if (typeof data === "string") {
        await writeFile(path, data, "utf-8")
        return Buffer.byteLength(data, "utf-8")
      } else if (data instanceof ArrayBuffer) {
        const buffer = Buffer.from(data)
        await writeFile(path, buffer)
        return buffer.length
      } else {
        await writeFile(path, data)
        return data.length
      }
    },
  }
}

// Bun namespace implementation
export const Bun = {
  file(path: string): BunFile {
    return createBunFile(path)
  },

  async write(
    path: string | BunFile,
    data: string | Uint8Array | ArrayBuffer | ReadableStream
  ): Promise<number> {
    const filePath = typeof path === "string" ? path : path.name
    const dir = dirname(filePath)

    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true })
    }

    if (data instanceof ReadableStream) {
      const chunks: Uint8Array[] = []
      const reader = data.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }
      const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0)
      const result = new Uint8Array(totalLength)
      let offset = 0
      for (const chunk of chunks) {
        result.set(chunk, offset)
        offset += chunk.length
      }
      writeFileSync(filePath, result)
      return result.length
    } else if (typeof data === "string") {
      writeFileSync(filePath, data, "utf-8")
      return Buffer.byteLength(data, "utf-8")
    } else if (data instanceof ArrayBuffer) {
      const buffer = Buffer.from(data)
      writeFileSync(filePath, buffer)
      return buffer.length
    } else {
      writeFileSync(filePath, data)
      return data.length
    }
  },

  spawn(cmd: string[], options?: BunSpawnOptions): BunSpawnResult {
    const [command, ...args] = cmd
    const proc = spawn(command, args, {
      cwd: options?.cwd,
      env: options?.env ? { ...process.env, ...options.env } : process.env,
      stdio: [
        options?.stdin || "pipe",
        options?.stdout || "pipe",
        options?.stderr || "pipe",
      ],
    })

    const exitPromise = new Promise<number>((resolve) => {
      proc.on("close", (code) => resolve(code ?? 0))
      proc.on("error", () => resolve(1))
    })

    return {
      pid: proc.pid || 0,
      stdin: proc.stdin,
      stdout: proc.stdout,
      stderr: proc.stderr,
      exited: exitPromise,
      kill(signal?: number) {
        proc.kill(signal)
      },
    }
  },

  which(cmd: string): string | null {
    try {
      const result = execSync(`which ${cmd}`, { encoding: "utf-8" }).trim()
      return result || null
    } catch {
      // Try 'where' on Windows
      try {
        const result = execSync(`where ${cmd}`, { encoding: "utf-8" })
          .trim()
          .split("\n")[0]
        return result || null
      } catch {
        return null
      }
    }
  },

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  },

  resolve(specifier: string, parent?: string): string {
    if (parent) {
      return resolve(dirname(parent), specifier)
    }
    return resolve(specifier)
  },

  async readableStreamToText(stream: ReadableStream<Uint8Array>): Promise<string> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    let result = ""

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      result += decoder.decode(value, { stream: true })
    }

    result += decoder.decode()
    return result
  },

  // Glob implementation
  Glob: class Glob {
    public pattern: string
    public cwd: string

    constructor(pattern: string, options?: { cwd?: string }) {
      this.pattern = pattern
      this.cwd = options?.cwd || process.cwd()
    }

    *scanSync(): Generator<string> {
      const files = this.findFiles(this.cwd, this.pattern)
      for (const file of files) {
        yield file
      }
    }

    async *scan(): AsyncGenerator<string> {
      const files = this.findFiles(this.cwd, this.pattern)
      for (const file of files) {
        yield file
      }
    }

    public findFiles(dir: string, pattern: string): string[] {
      const results: string[] = []
      const regex = this.patternToRegex(pattern)

      const walk = (currentDir: string, relativePath: string = "") => {
        try {
          const entries = readdirSync(currentDir, { withFileTypes: true })
          for (const entry of entries) {
            const fullPath = join(currentDir, entry.name)
            const relPath = relativePath ? join(relativePath, entry.name) : entry.name

            if (entry.isDirectory()) {
              if (pattern.includes("**")) {
                walk(fullPath, relPath)
              }
            } else if (entry.isFile()) {
              if (regex.test(relPath) || regex.test(entry.name)) {
                results.push(relPath)
              }
            }
          }
        } catch {
          // Ignore permission errors
        }
      }

      walk(dir)
      return results
    }

    public patternToRegex(pattern: string): RegExp {
      let regexStr = pattern
        .replace(/\./g, "\\.")
        .replace(/\*\*/g, "{{GLOBSTAR}}")
        .replace(/\*/g, "[^/]*")
        .replace(/\{\{GLOBSTAR\}\}/g, ".*")
        .replace(/\?/g, ".")

      return new RegExp(`^${regexStr}$`)
    }
  },
}

// Shell command result interface
interface ShellResult {
  stdout: Buffer
  stderr: Buffer
  exitCode: number
  text(): string
  json(): any
}

// Shell command builder
class ShellCommand {
  private command: string
  private _cwd: string = process.cwd()
  private _env: Record<string, string> = {}
  private _quiet: boolean = false
  private _nothrow: boolean = false

  constructor(command: string) {
    this.command = command
  }

  cwd(dir: string): ShellCommand {
    this._cwd = dir
    return this
  }

  env(vars: Record<string, string>): ShellCommand {
    this._env = { ...this._env, ...vars }
    return this
  }

  quiet(): ShellCommand {
    this._quiet = true
    return this
  }

  nothrow(): ShellCommand {
    this._nothrow = true
    return this
  }

  throws(shouldThrow: boolean): ShellCommand {
    this._nothrow = !shouldThrow
    return this
  }

  async text(): Promise<string> {
    const result = await this.run()
    return result.text()
  }

  async json(): Promise<any> {
    const result = await this.run()
    return result.json()
  }

  then<T>(
    onFulfilled?: (value: ShellResult) => T | PromiseLike<T>,
    onRejected?: (reason: any) => T | PromiseLike<T>
  ): Promise<T> {
    return this.run().then(onFulfilled, onRejected)
  }

  private async run(): Promise<ShellResult> {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.command, [], {
        cwd: this._cwd,
        env: { ...process.env, ...this._env },
        shell: true,
        stdio: ["inherit", "pipe", "pipe"],
      })

      const stdoutChunks: Buffer[] = []
      const stderrChunks: Buffer[] = []

      proc.stdout?.on("data", (chunk) => {
        stdoutChunks.push(chunk)
        if (!this._quiet) {
          process.stdout.write(chunk)
        }
      })

      proc.stderr?.on("data", (chunk) => {
        stderrChunks.push(chunk)
        if (!this._quiet) {
          process.stderr.write(chunk)
        }
      })

      proc.on("close", (code) => {
        const stdout = Buffer.concat(stdoutChunks)
        const stderr = Buffer.concat(stderrChunks)
        const exitCode = code ?? 0

        const result: ShellResult = {
          stdout,
          stderr,
          exitCode,
          text() {
            return stdout.toString("utf-8").trim()
          },
          json() {
            return JSON.parse(stdout.toString("utf-8"))
          },
        }

        if (exitCode !== 0 && !this._nothrow) {
          const error = new Error(
            `Command failed with exit code ${exitCode}: ${this.command}`
          ) as Error & { exitCode: number; stdout: Buffer; stderr: Buffer }
          error.exitCode = exitCode
          error.stdout = stdout
          error.stderr = stderr
          reject(error)
        } else {
          resolve(result)
        }
      })

      proc.on("error", (err) => {
        if (this._nothrow) {
          resolve({
            stdout: Buffer.from(""),
            stderr: Buffer.from(err.message),
            exitCode: 1,
            text() {
              return ""
            },
            json() {
              return null
            },
          })
        } else {
          reject(err)
        }
      })
    })
  }
}

// Shell template literal function
export function $(
  strings: TemplateStringsArray,
  ...values: any[]
): ShellCommand {
  let command = ""
  for (let i = 0; i < strings.length; i++) {
    command += strings[i]
    if (i < values.length) {
      const value = values[i]
      if (typeof value === "string") {
        // Escape shell special characters
        command += value.replace(/(["\s'$`\\])/g, "\\$1")
      } else {
        command += String(value)
      }
    }
  }
  return new ShellCommand(command.trim())
}

// Helper to convert ReadableStream to text
export async function readableStreamToText(
  stream: ReadableStream<Uint8Array>
): Promise<string> {
  return Bun.readableStreamToText(stream)
}

// Helper to read text file at runtime (for .txt imports)
export function readTextFile(relativePath: string, importMetaUrl: string): string {
  const __filename = fileURLToPath(importMetaUrl)
  const __dirname = dirname(__filename)
  const fullPath = resolve(__dirname, relativePath)
  return readFileSync(fullPath, "utf-8")
}

// Helper to get file path (for { type: "file" } imports)
export function getFilePath(relativePath: string, importMetaUrl: string): string {
  const __filename = fileURLToPath(importMetaUrl)
  const __dirname = dirname(__filename)
  return resolve(__dirname, relativePath)
}

// Export types
export type { ShellResult, ShellCommand }
