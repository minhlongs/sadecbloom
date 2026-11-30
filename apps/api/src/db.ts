import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface DbRow {
  [key: string]: unknown;
}

export class LocalSqliteDb {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  all<T = DbRow>(sql: string, params: SQLInputValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as unknown as T[];
  }

  get<T = DbRow>(sql: string, params: SQLInputValue[] = []): T | undefined {
    const stmt = this.db.prepare(sql);
    return stmt.get(...params) as unknown as T | undefined;
  }

  run(sql: string, params: SQLInputValue[] = []): { changes: number; lastInsertRowid: number | bigint } {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params);
    return { changes: Number(res.changes), lastInsertRowid: res.lastInsertRowid };
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}

const MIGRATION_VERSION_ALIASES: Readonly<Record<string, string>> = {
  '0002_revops_schema.sql': '0003_revops_schema.sql',
  '0003_seller_os_synthetic.sql': '0004_seller_os_synthetic.sql',
  '0004_buyer_compare_synthetic.sql': '0005_buyer_compare_synthetic.sql',
  '0005_sc05_first_revenue_closure.sql': '0006_sc05_first_revenue_closure.sql',
  '0006_sc06_orca_outbox_and_access.sql': '0007_sc06_orca_outbox_and_access.sql',
};

const LEGACY_MIGRATION_RENAMES: ReadonlyArray<readonly [string, string]> = [
  ['0006_sc06_orca_outbox_and_access.sql', '0007_sc06_orca_outbox_and_access.sql'],
  ['0005_sc05_first_revenue_closure.sql', '0006_sc05_first_revenue_closure.sql'],
  ['0004_buyer_compare_synthetic.sql', '0005_buyer_compare_synthetic.sql'],
  ['0003_seller_os_synthetic.sql', '0004_seller_os_synthetic.sql'],
  ['0002_revops_schema.sql', '0003_revops_schema.sql'],
];

export function applyMigrations(db: LocalSqliteDb, migrationsDir: string): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );`);

  db.transaction(() => {
    for (const [oldName, newName] of LEGACY_MIGRATION_RENAMES) {
      db.run(
        `UPDATE schema_migrations
         SET version = ?
         WHERE version = ?
           AND NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = ?)`,
        [newName, oldName, newName]
      );
    }
  });

  // Safely remap legacy migration filenames from duplicate 0002_ prefix recovery
  // so existing local SQLite databases do not re-run already-applied migrations.
  for (const [legacyVersion, canonicalVersion] of Object.entries(MIGRATION_VERSION_ALIASES)) {
    const hasLegacy = db.get<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = ?',
      [legacyVersion]
    );
    if (!hasLegacy) continue;
    const hasCanonical = db.get<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = ?',
      [canonicalVersion]
    );
    db.transaction(() => {
      if (!hasCanonical) {
        db.run('UPDATE schema_migrations SET version = ? WHERE version = ?', [
          canonicalVersion,
          legacyVersion,
        ]);
      } else {
        db.run('DELETE FROM schema_migrations WHERE version = ?', [legacyVersion]);
      }
    });
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    const existing = db.get<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = ?',
      [file]
    );
    if (existing) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
    });
    applied.push(file);
  }
  return applied;
}
