import type { SQLInputValue } from 'node:sqlite';
import type { LocalSqliteDb } from './db.js';

export type SqlParam = string | number | bigint | Uint8Array | null;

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

export class LocalSqliteAsyncAdapter implements AsyncDbAdapter {
  private readonly db: LocalSqliteDb;

  constructor(db: LocalSqliteDb) {
    this.db = db;
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T | null> {
    const row = this.db.get<T>(sql, params as unknown as SQLInputValue[]);
    return row ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqlParam[] = []
  ): Promise<T[]> {
    return this.db.all<T>(sql, params as unknown as SQLInputValue[]);
  }

  async run(sql: string, params: readonly SqlParam[] = []): Promise<AsyncRunResult> {
    return this.db.run(sql, params as unknown as SQLInputValue[]);
  }

  async batch(statements: readonly AsyncBatchStatement[]): Promise<AsyncRunResult[]> {
    return this.db.transaction(() =>
      statements.map((stmt) =>
        this.db.run(stmt.sql, (stmt.params ?? []) as unknown as SQLInputValue[])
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

export class D1AsyncAdapter implements AsyncDbAdapter {
  private readonly d1: D1DatabaseLike;

  constructor(d1: D1DatabaseLike) {
    this.d1 = d1;
  }

  private prepareBound(sql: string, params: readonly SqlParam[] = []): D1PreparedStatementLike {
    const stmt = this.d1.prepare(sql);
    return params.length > 0 ? stmt.bind(...params) : stmt;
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
