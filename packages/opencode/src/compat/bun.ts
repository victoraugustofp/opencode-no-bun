/**
 * Bun Compatibility Layer for Node.js
 *
 * This module provides Node.js implementations of Bun APIs used throughout the codebase.
 * It allows the project to run on Node.js without requiring Bun.
 */

import { spawn as nodeSpawn, execSync, type SpawnOptions, type ChildProcess } from "child_process"
import * as fs from "fs"
import * as fsPromises from "fs/promises"
import * as path from "path"
import { fileURLToPath as nodeFileURLToPath, pathToFileURL as nodePathToFileURL } from "url"
import { Readable } from "stream"
import { glob as fastGlob } from "fast-glob"

// Re-export Node.js url utilities
export const fileURLToPath = nodeFileURLToPath
export const pathToFileURL = nodePathToFileURL

/**
 * BunFile-compatible interface for file operations
 */
export interface BunFile {
  name: string
  size: number
  type: string
  exists(): Promise<boolean>
  text(): Promise<string>
  json(): Promise<any>
  arrayBuffer(): Promise<ArrayBuffer>
  bytes(): Promise<Uint8Array>
  stat(): Promise<fs.Stats>
  write(content: string | Buffer | ArrayBuffer): Promise<number>
}

/**
 * SystemError type for compatibility
 */
export interface SystemError extends Error {
  code?: string
  errno?: number
  syscall?: string
  path?: string
}

/**
 * Spawn options compatible with Bun.spawn
 */
export interface BunSpawnOptions {
  cwd?: string
  env?: Record<string, string | undefined>
  stdin?: "pipe" | "inherit" | "ignore" | null
  stdout?: "pipe" | "inherit" | "ignore" | null
  stderr?: "pipe" | "inherit" | "ignore" | null
  detached?: boolean
}

/**
 * Spawn result compatible with Bun.spawn
 */
export interface BunSpawnResult {
  pid: number
  exitCode: number | null
  exited: Promise<number>
  stdout: ReadableStream<Uint8Array> | null
  stderr: ReadableStream<Uint8Array> | null
  stdin: WritableStream<Uint8Array> | null
  kill(signal?: NodeJS.Signals): void
}

/**
 * Convert Node.js Readable stream to Web ReadableStream
 */
function nodeStreamToWebStream(nodeStream: Readable | null): ReadableStream<Uint8Array> | null {
  if (!nodeStream) return null

  return new ReadableStream({
    start(controller) {
      nodeStream.on("data", (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk))
      })
      nodeStream.on("end", () => {
        controller.close()
      })
      nodeStream.on("error", (err) => {
        controller.error(err)
      })
    },
    cancel() {
      nodeStream.destroy()
    },
  })
}

/**
 * Convert ReadableStream to text
 */
export async function readableStreamToText(stream: ReadableStream<Uint8Array> | Readable): Promise<string> {
  if (stream instanceof Readable) {
    const chunks: Buffer[] = []
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk))
    }
    return Buffer.concat(chunks).toString("utf-8")
  }

  const reader = stream.getReader()
  const chunks: Uint8Array[] = []

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(value)
  }

  const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }

  return new TextDecoder().decode(result)
}

/**
 * Glob class compatible with Bun.Glob
 */
export class Glob {
  private pattern: string

  constructor(pattern: string) {
    this.pattern = pattern
  }

  match(str: string): boolean {
    // Simple glob matching using minimatch-like logic
    const regex = this.patternToRegex(this.pattern)
    return regex.test(str)
  }

  async *scan(options: {
    cwd?: string
    absolute?: boolean
    onlyFiles?: boolean
    followSymlinks?: boolean
    dot?: boolean
  }): AsyncGenerator<string> {
    const cwd = options.cwd || process.cwd()
    const results = await fastGlob(this.pattern, {
      cwd,
      absolute: options.absolute ?? false,
      onlyFiles: options.onlyFiles ?? true,
      followSymbolicLinks: options.followSymlinks ?? true,
      dot: options.dot ?? false,
    })

    for (const result of results) {
      yield result
    }
  }

  private patternToRegex(pattern: string): RegExp {
    let regexStr = pattern
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "{{GLOBSTAR}}")
      .replace(/\*/g, "[^/]*")
      .replace(/\?/g, "[^/]")
      .replace(/{{GLOBSTAR}}/g, ".*")

    // Handle brace expansion like {js,ts}
    regexStr = regexStr.replace(/\\\{([^}]+)\\\}/g, (_, group) => {
      const options = group.split(",").map((s: string) => s.trim())
      return `(${options.join("|")})`
    })

    return new RegExp(`^${regexStr}$`)
  }
}

/**
 * Bun namespace with Node.js implementations
 */
export const Bun = {
  /**
   * Create a BunFile-compatible object for file operations
   */
  file(filePath: string): BunFile {
    const resolvedPath = path.resolve(filePath)

    // Helper to get MIME type from file extension
    const getMimeType = (filepath: string): string => {
      const ext = path.extname(filepath).toLowerCase()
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
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
        ".ico": "image/x-icon",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".mp4": "video/mp4",
        ".webm": "video/webm",
        ".woff": "font/woff",
        ".woff2": "font/woff2",
        ".ttf": "font/ttf",
        ".otf": "font/otf",
        ".zip": "application/zip",
        ".gz": "application/gzip",
        ".tar": "application/x-tar",
        ".md": "text/markdown",
        ".ts": "text/typescript",
        ".tsx": "text/typescript",
        ".jsx": "text/javascript",
        ".yaml": "text/yaml",
        ".yml": "text/yaml",
        ".toml": "text/toml",
      }
      return mimeTypes[ext] || "application/octet-stream"
    }

    return {
      name: resolvedPath,
      get size(): number {
        try {
          return fs.statSync(resolvedPath).size
        } catch {
          return 0
        }
      },
      get type(): string {
        return getMimeType(resolvedPath)
      },
      async exists(): Promise<boolean> {
        try {
          await fsPromises.access(resolvedPath)
          return true
        } catch {
          return false
        }
      },
      async text(): Promise<string> {
        return fsPromises.readFile(resolvedPath, "utf-8")
      },
      async json(): Promise<any> {
        const content = await fsPromises.readFile(resolvedPath, "utf-8")
        return JSON.parse(content)
      },
      async arrayBuffer(): Promise<ArrayBuffer> {
        const buffer = await fsPromises.readFile(resolvedPath)
        return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      },
      async bytes(): Promise<Uint8Array> {
        const buffer = await fsPromises.readFile(resolvedPath)
        return new Uint8Array(buffer)
      },
      async stat(): Promise<fs.Stats> {
        return fsPromises.stat(resolvedPath)
      },
      async write(content: string | Buffer | ArrayBuffer): Promise<number> {
        const data = content instanceof ArrayBuffer ? Buffer.from(content) : content
        await fsPromises.writeFile(resolvedPath, data)
        return typeof data === "string" ? Buffer.byteLength(data) : data.length
      },
    }
  },

  /**
   * Write content to a file
   */
  async write(filePath: string, content: string | Buffer | ArrayBuffer | Uint8Array): Promise<number> {
    const resolvedPath = path.resolve(filePath)
    const dir = path.dirname(resolvedPath)

    // Ensure directory exists
    await fsPromises.mkdir(dir, { recursive: true })

    let data: Buffer
    if (content instanceof ArrayBuffer) {
      data = Buffer.from(content)
    } else if (content instanceof Uint8Array) {
      data = Buffer.from(content)
    } else if (typeof content === "string") {
      data = Buffer.from(content, "utf-8")
    } else {
      data = content
    }

    await fsPromises.writeFile(resolvedPath, data)
    return data.length
  },

  /**
   * Spawn a process (Bun.spawn compatible)
   */
  spawn(
    cmd: string | string[],
    options?: BunSpawnOptions,
  ): BunSpawnResult {
    const command = Array.isArray(cmd) ? cmd[0] : cmd
    const args = Array.isArray(cmd) ? cmd.slice(1) : []

    const spawnOptions: SpawnOptions = {
      cwd: options?.cwd,
      env: { ...process.env, ...options?.env } as NodeJS.ProcessEnv,
      stdio: [
        options?.stdin === "pipe" ? "pipe" : options?.stdin ?? "ignore",
        options?.stdout === "pipe" ? "pipe" : options?.stdout ?? "pipe",
        options?.stderr === "pipe" ? "pipe" : options?.stderr ?? "pipe",
      ],
      detached: options?.detached,
    }

    const proc = nodeSpawn(command, args, spawnOptions)

    let exitCode: number | null = null
    const exitedPromise = new Promise<number>((resolve) => {
      proc.on("exit", (code) => {
        exitCode = code ?? 0
        resolve(exitCode)
      })
      proc.on("error", () => {
        exitCode = 1
        resolve(1)
      })
    })

    return {
      pid: proc.pid ?? 0,
      get exitCode() {
        return exitCode
      },
      exited: exitedPromise,
      stdout: nodeStreamToWebStream(proc.stdout),
      stderr: nodeStreamToWebStream(proc.stderr),
      stdin: null, // TODO: implement if needed
      kill(signal?: NodeJS.Signals) {
        proc.kill(signal)
      },
    }
  },

  /**
   * Find an executable in PATH (Bun.which compatible)
   */
  which(executable: string, options?: { PATH?: string }): string | null {
    const pathEnv = options?.PATH ?? process.env.PATH ?? ""
    const pathSeparator = process.platform === "win32" ? ";" : ":"
    const paths = pathEnv.split(pathSeparator)

    const extensions = process.platform === "win32" ? [".exe", ".cmd", ".bat", ".com", ""] : [""]

    for (const dir of paths) {
      for (const ext of extensions) {
        const fullPath = path.join(dir, executable + ext)
        try {
          fs.accessSync(fullPath, fs.constants.X_OK)
          return fullPath
        } catch {
          // Continue searching
        }
      }
    }

    return null
  },

  /**
   * Sleep for a specified number of milliseconds
   */
  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  },

  /**
   * Convert ReadableStream to text
   */
  readableStreamToText,

  /**
   * Glob class
   */
  Glob,

  /**
   * Resolve a module path (Bun.resolve compatible)
   * This uses Node.js require.resolve to find module paths
   */
  async resolve(moduleId: string, parent?: string): Promise<string> {
    const { createRequire } = await import("module")
    const require = createRequire(parent ? path.resolve(parent, "package.json") : process.cwd() + "/package.json")
    return require.resolve(moduleId)
  },
}

/**
 * Shell command result interface
 */
interface ShellResult {
  stdout: Buffer
  stderr: Buffer
  exitCode: number
  text(): string
  json(): any
}

/**
 * Shell command builder interface
 */
interface ShellCommand {
  cwd(dir: string): ShellCommand
  env(env: Record<string, string>): ShellCommand
  quiet(): ShellCommand
  nothrow(): ShellCommand
  throws(shouldThrow: boolean): ShellCommand
  text(): Promise<string>
  json(): Promise<any>
  then<T>(onfulfilled?: (value: ShellResult) => T | PromiseLike<T>): Promise<T>
}

/**
 * Create a shell command builder
 */
function createShellCommand(command: string): ShellCommand {
  let cwd = process.cwd()
  let env: Record<string, string> = {}
  let quiet = false
  let shouldThrow = true

  const execute = async (): Promise<ShellResult> => {
    return new Promise((resolve, reject) => {
      const shell = process.platform === "win32" ? "cmd.exe" : "/bin/sh"
      const shellArgs = process.platform === "win32" ? ["/c", command] : ["-c", command]

      const proc = nodeSpawn(shell, shellArgs, {
        cwd,
        env: { ...process.env, ...env },
        stdio: ["ignore", "pipe", "pipe"],
      })

      const stdoutChunks: Buffer[] = []
      const stderrChunks: Buffer[] = []

      proc.stdout?.on("data", (chunk) => stdoutChunks.push(chunk))
      proc.stderr?.on("data", (chunk) => stderrChunks.push(chunk))

      proc.on("error", (err) => {
        if (shouldThrow) {
          reject(err)
        } else {
          resolve({
            stdout: Buffer.concat(stdoutChunks),
            stderr: Buffer.concat(stderrChunks),
            exitCode: 1,
            text() {
              return this.stdout.toString("utf-8")
            },
            json() {
              return JSON.parse(this.stdout.toString("utf-8"))
            },
          })
        }
      })

      proc.on("exit", (code) => {
        const result: ShellResult = {
          stdout: Buffer.concat(stdoutChunks),
          stderr: Buffer.concat(stderrChunks),
          exitCode: code ?? 0,
          text() {
            return this.stdout.toString("utf-8")
          },
          json() {
            return JSON.parse(this.stdout.toString("utf-8"))
          },
        }

        if (shouldThrow && code !== 0) {
          const error = new Error(`Command failed with exit code ${code}: ${command}`)
          ;(error as any).exitCode = code
          ;(error as any).stdout = result.stdout
          ;(error as any).stderr = result.stderr
          reject(error)
        } else {
          resolve(result)
        }
      })
    })
  }

  const builder: ShellCommand = {
    cwd(dir: string) {
      cwd = dir
      return builder
    },
    env(newEnv: Record<string, string>) {
      env = { ...env, ...newEnv }
      return builder
    },
    quiet() {
      quiet = true
      return builder
    },
    nothrow() {
      shouldThrow = false
      return builder
    },
    throws(value: boolean) {
      shouldThrow = value
      return builder
    },
    async text() {
      const result = await execute()
      return result.stdout.toString("utf-8")
    },
    async json() {
      const result = await execute()
      return JSON.parse(result.stdout.toString("utf-8"))
    },
    then<T>(onfulfilled?: (value: ShellResult) => T | PromiseLike<T>): Promise<T> {
      return execute().then(onfulfilled) as Promise<T>
    },
  }

  return builder
}

/**
 * Template literal tag for shell commands (Bun's $ compatible)
 *
 * Usage:
 *   const result = await $`ls -la`
 *   const text = await $`echo hello`.text()
 *   const result = await $`git status`.cwd('/path/to/repo').quiet().nothrow()
 */
export function $(strings: TemplateStringsArray, ...values: any[]): ShellCommand {
  let command = ""

  for (let i = 0; i < strings.length; i++) {
    command += strings[i]
    if (i < values.length) {
      const value = values[i]
      if (value && typeof value === "object" && "raw" in value) {
        // Handle raw strings like $`${{ raw: command }}`
        command += value.raw
      } else {
        // Escape shell special characters for safety
        const escaped = String(value).replace(/(["\s'$`\\])/g, "\\$1")
        command += escaped
      }
    }
  }

  return createShellCommand(command)
}

/**
 * Read a text file synchronously relative to a module URL
 * This is a helper to replace Bun's ability to import .txt files directly
 */
export function readTextFile(importMetaUrl: string, relativePath: string): string {
  const currentDir = path.dirname(nodeFileURLToPath(importMetaUrl))
  const filePath = path.resolve(currentDir, relativePath)
  return fs.readFileSync(filePath, "utf-8")
}

// Default export for convenience
export default { Bun, $, readableStreamToText, fileURLToPath, pathToFileURL, Glob, readTextFile }
