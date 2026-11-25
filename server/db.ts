import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const dataDir =
  process.env.CODEX_USAGE_DIR ??
  join(homedir(), 'AppData', 'Local', 'CodexUsage')
mkdirSync(dataDir, { recursive: true })
export const db = new DatabaseSync(join(dataDir, 'usage.sqlite'), {
  timeout: 5000,
})
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, time INTEGER NOT NULL, thread TEXT NOT NULL, model TEXT,
    input INTEGER, cached INTEGER, output INTEGER, writes INTEGER, retention TEXT,
    tier TEXT, elapsed REAL
  );
  CREATE INDEX IF NOT EXISTS by_time ON requests(time);
  CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, name TEXT, project TEXT, label TEXT);
  CREATE TABLE IF NOT EXISTS collection (singleton INTEGER PRIMARY KEY CHECK(singleton=1), started INTEGER, enabled INTEGER);
`)
export const collection = () =>
  db.prepare('SELECT started, enabled FROM collection').get() as
    | { started: number; enabled: number }
    | undefined
export const port = Number(process.env.CODEX_USAGE_PORT ?? 4318)
export const endpoint = 'http://127.0.0.1:' + port + '/v1/logs'
