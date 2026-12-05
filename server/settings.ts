import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { home } from './rollout.ts'

const file = () => join(home, 'codex-usage', 'settings.json')

export function readTheme() {
  const path = file()
  if (!existsSync(path)) return 'default'
  const { themeId } = JSON.parse(readFileSync(path, 'utf8')) as { themeId?: string }
  return themeId ?? 'default'
}

export function writeTheme(themeId: string) {
  mkdirSync(join(home, 'codex-usage'), { recursive: true })
  writeFileSync(file(), JSON.stringify({ themeId }) + '\n')
}
