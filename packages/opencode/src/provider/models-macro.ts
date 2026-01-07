import { Bun } from "../compat/bun"

export async function data() {
  const path = process.env.MODELS_DEV_API_JSON
  if (path) {
    const file = Bun.file(path)
    if (await file.exists()) {
      return await file.text()
    }
  }
  const json = await fetch("https://models.dev/api.json").then((x) => x.text())
  return json
}
