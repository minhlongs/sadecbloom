export type SqlParam = string | number | bigint | Uint8Array | null | undefined;

export interface AsyncRunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

export interface AsyncBatchStatement {
  sql: string;
  params?: readonly SqlParam[];
}

export interface AsyncDbAdapter {
  first<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  run(sql: string, params?: readonly SqlParam[]): Promise<AsyncRunResult>;
  batch(statements: readonly AsyncBatchStatement[]): Promise<AsyncRunResult[]>;
}

export interface SyncSqliteLike {
  get<T = Record<string, unknown>>(sql: string, params?: never[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: never[]): T[];
  run(sql: string, params?: never[]): { changes: number; lastInsertRowid: number | bigint };
  transaction<T>(fn: () => T): T;
}

function normalizeSqliteParam(value: SqlParam): string | number | bigint | Uint8Array | null {
  return value === undefined ? null : value;
}

export class LocalSqliteAsyncAdapter implements AsyncDbAdapter {
  private readonly db: SyncSqliteLike;

  constructor(db: SyncSqliteLike) {
    this.db = db;
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T | null> {
    const normalized = params.map(normalizeSqliteParam);
    const row = this.db.get<T>(sql, normalized as never[]);
    return row ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T[]> {
    const normalized = params.map(normalizeSqliteParam);
    return this.db.all<T>(sql, normalized as never[]);
  }

  async run(sql: string, params: readonly SqlParam[] = []): Promise<AsyncRunResult> {
    const normalized = params.map(normalizeSqliteParam);
    return this.db.run(sql, normalized as never[]);
  }

  async batch(statements: readonly AsyncBatchStatement[]): Promise<AsyncRunResult[]> {
    return this.db.transaction(() =>
      statements.map((stmt) =>
        this.db.run(stmt.sql, (stmt.params ?? []).map(normalizeSqliteParam) as never[])
      )
    );
  }
}

export interface D1ResultMetaLike {
  changes?: number;
  last_row_id?: number;
}

export interface D1ExecResultLike<T = unknown> {
  results?: T[];
  success?: boolean;
  meta?: D1ResultMetaLike;
}

export interface D1PreparedStatementLike {
  bind(...values: readonly unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1ExecResultLike<T>>;
  run(): Promise<D1ExecResultLike>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: readonly D1PreparedStatementLike[]): Promise<D1ExecResultLike<T>[]>;
}

function normalizeD1Param(value: SqlParam): string | number | Uint8Array | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'bigint') return Number(value);
  return value;
}

export class D1AsyncAdapter implements AsyncDbAdapter {
  private readonly d1: D1DatabaseLike;

  constructor(d1: D1DatabaseLike) {
    this.d1 = d1;
  }

  private prepareBound(sql: string, params: readonly SqlParam[] = []): D1PreparedStatementLike {
    const stmt = this.d1.prepare(sql);
    if (params.length === 0) return stmt;
    const normalized = params.map(normalizeD1Param);
    return stmt.bind(...normalized);
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T | null> {
    const row = await this.prepareBound(sql, params).first<T>();
    return row ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T[]> {
    const res = await this.prepareBound(sql, params).all<T>();
    return res.results ?? [];
  }

  async run(sql: string, params: readonly SqlParam[] = []): Promise<AsyncRunResult> {
    const res = await this.prepareBound(sql, params).run();
    return {
      changes: Number(res.meta?.changes ?? 0),
      lastInsertRowid: Number(res.meta?.last_row_id ?? 0),
    };
  }

  async batch(statements: readonly AsyncBatchStatement[]): Promise<AsyncRunResult[]> {
    if (statements.length === 0) return [];
    const prepared = statements.map((s) => this.prepareBound(s.sql, s.params ?? []));
    const results = await this.d1.batch(prepared);
    return results.map((res) => ({
      changes: Number(res.meta?.changes ?? 0),
      lastInsertRowid: Number(res.meta?.last_row_id ?? 0),
    }));
  }
}
