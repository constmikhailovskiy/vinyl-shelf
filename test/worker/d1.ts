import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** A D1 stand-in on Node's built-in SQLite, in memory, with the migrations applied: the subset the Worker uses. */
export function fakeD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/0001_sync.sql", "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first<T>() { return (db.prepare(sql).get(...(args as never[])) ?? null) as T | null; },
    async all<T>() { return { results: db.prepare(sql).all(...(args as never[])) as T[], success: true, meta: {} }; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return {
    prepare: (sql: string) => stmt(sql),
    async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const s of list) out.push(await s.run()); return out; },
  } as unknown as D1Database;
}
