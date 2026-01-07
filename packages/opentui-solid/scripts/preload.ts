import solidTransformPlugin from "./solid-plugin"

// Note: This preload script was originally designed for Bun's plugin system.
// For Node.js compatibility, it now exports the plugin for use with esbuild.

// Export the plugin for use with esbuild or other bundlers
export { solidTransformPlugin }
export default solidTransformPlugin
