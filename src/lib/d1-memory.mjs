import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const DEFAULT_SCHEMA_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../db/schema.sql"
);

function normalizeRow(row) {
  if (row === undefined || row === null) return null;
  return Object.assign({}, row);
}

class D1PreparedStatement {
  constructor(db, sql, params = []) {
    this._db = db;
    this._sql = sql;
    this._params = params;
  }

  bind(...args) {
    return new D1PreparedStatement(this._db, this._sql, args);
  }

  _prepare() {
    return this._db.prepare(this._sql);
  }

  async first(colName) {
    const stmt = this._prepare();
    const row = normalizeRow(stmt.get(...this._params));
    if (row === null) return null;
    if (colName !== undefined) {
      return row[colName] ?? null;
    }
    return row;
  }

  async all() {
    const stmt = this._prepare();
    const rows = stmt.all(...this._params).map(normalizeRow);
    return {
      results: rows,
      success: true,
      meta: {
        duration: 0,
        changes: 0,
        last_row_id: 0,
      },
    };
  }

  async run() {
    const stmt = this._prepare();
    const info = stmt.run(...this._params);
    return {
      success: true,
      meta: {
        duration: 0,
        changes: Number(info?.changes ?? 0),
        last_row_id: Number(info?.lastInsertRowid ?? 0),
      },
    };
  }

  async raw(options = {}) {
    const stmt = this._prepare();
    const cols = stmt.columns().map((c) => c.name);
    const rows = stmt.all(...this._params).map((r) => cols.map((c) => r[c]));
    if (options.columnNames) {
      return [cols, ...rows];
    }
    return rows;
  }

  _executeForBatch() {
    const stmt = this._prepare();
    if (stmt.columns().length > 0) {
      const rows = stmt.all(...this._params).map(normalizeRow);
      return {
        results: rows,
        success: true,
        meta: {
          duration: 0,
          changes: 0,
          last_row_id: 0,
        },
      };
    }
    const info = stmt.run(...this._params);
    return {
      results: [],
      success: true,
      meta: {
        duration: 0,
        changes: Number(info?.changes ?? 0),
        last_row_id: Number(info?.lastInsertRowid ?? 0),
      },
    };
  }
}

/**
 * In-memory (or file-backed) Cloudflare D1 adapter built on Node's built-in `node:sqlite`.
 */
export class D1Memory {
  /**
   * @param {object} [options]
   * @param {string} [options.filename] SQLite filename (defaults to ":memory:")
   * @param {string} [options.schemaPath] Path to SQL schema file (defaults to db/schema.sql)
   * @param {boolean} [options.skipSchema] Skip automatic schema initialization
   */
  constructor(options = {}) {
    this.db = new DatabaseSync(options.filename || ":memory:");
    if (!options.skipSchema) {
      const schemaPath = options.schemaPath || DEFAULT_SCHEMA_PATH;
      const schemaSql = fs.readFileSync(schemaPath, "utf8");
      this.db.exec(schemaSql);
    }
  }

  /**
   * Prepare a D1-compatible SQL statement.
   * @param {string} sql
   * @returns {D1PreparedStatement}
   */
  prepare(sql) {
    return new D1PreparedStatement(this.db, sql);
  }

  /**
   * Execute raw SQL statements.
   * @param {string} sql
   * @returns {Promise<{ count: number, duration: number }>}
   */
  async exec(sql) {
    this.db.exec(sql);
    const count = sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean).length;
    return { count, duration: 0 };
  }

  /**
   * Execute an array of prepared statements in a single transaction.
   * @param {D1PreparedStatement[]} statements
   * @returns {Promise<Array<{ results: any[], success: boolean, meta: object }>>}
   */
  async batch(statements) {
    const out = [];
    this.db.exec("BEGIN");
    try {
      for (const stmt of statements) {
        out.push(stmt._executeForBatch());
      }
      this.db.exec("COMMIT");
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
    return out;
  }

  close() {
    this.db.close();
  }
}
