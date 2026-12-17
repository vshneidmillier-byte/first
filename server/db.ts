import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"

// One SQLite file (Node's built-in driver, nothing to install). Each module
// keeps its own collections in it; a collection is a keyed set of JSON
// documents, returned in the order they were first written.
//
// DATABASE_PATH picks the file; tests run in memory.

const holder = globalThis as unknown as { __db?: DatabaseSync }

function open() {
  const path =
    process.env.DATABASE_PATH ??
    (process.env.VITEST ? ":memory:" : "data/portal.db")
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS docs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection TEXT NOT NULL,
      key TEXT NOT NULL,
      json TEXT NOT NULL,
      UNIQUE (collection, key)
    );
  `)
  return db
}

const db = (holder.__db ??= open())

const selectOne = db.prepare("SELECT json FROM docs WHERE collection = ? AND key = ?")
const selectAll = db.prepare("SELECT json FROM docs WHERE collection = ? ORDER BY id")
const count = db.prepare("SELECT COUNT(*) AS n FROM docs WHERE collection = ?")
const upsert = db.prepare(
  `INSERT INTO docs (collection, key, json) VALUES (?, ?, ?)
   ON CONFLICT (collection, key) DO UPDATE SET json = excluded.json`
)
const removeAll = db.prepare("DELETE FROM docs WHERE collection = ?")
const removeOne = db.prepare("DELETE FROM docs WHERE collection = ? AND key = ?")

export class Collection<T> {
  constructor(private readonly name: string) {}

  /** A copy of the stored document: change it, then set() it back. */
  get(key: string): T | undefined {
    const row = selectOne.get(this.name, key) as { json: string } | undefined
    return row ? (JSON.parse(row.json) as T) : undefined
  }

  set(key: string, value: T) {
    upsert.run(this.name, key, JSON.stringify(value))
  }

  values(): T[] {
    return (selectAll.all(this.name) as { json: string }[]).map(
      (row) => JSON.parse(row.json) as T
    )
  }

  get size() {
    return (count.get(this.name) as { n: number }).n
  }

  delete(key: string) {
    removeOne.run(this.name, key)
  }

  clear() {
    removeAll.run(this.name)
  }
}

/** All writes inside fn are saved together, or not at all if it throws. */
export function atomic<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE")
  try {
    const result = fn()
    db.exec("COMMIT")
    return result
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
}
