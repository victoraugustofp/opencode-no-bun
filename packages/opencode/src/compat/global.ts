/**
 * Global Bun Compatibility Setup
 *
 * This file sets up the Bun global object for Node.js compatibility.
 * It must be imported before any other code that uses Bun APIs.
 */

import { Bun, Glob, readableStreamToText } from "./bun"

// Extend the global namespace to include Bun
declare global {
  var Bun: typeof import("./bun").Bun
  var BunGlob: typeof Glob
}

// Set up Bun as a global
;(globalThis as any).Bun = Bun
;(globalThis as any).BunGlob = Glob

// Also export for direct imports
export { Bun, Glob, readableStreamToText }
