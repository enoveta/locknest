// Browser database: SQLite compiled to WebAssembly (sql.js), saved to
// localStorage after every write so data survives a page reload.
import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { returnsRows, type QueryResult, type SqlParam } from './queryTypes';

const STORAGE_KEY = 'locknest.web.database';

let databasePromise: Promise<Database> | null = null;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function openDatabase(): Promise<Database> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return new SQL.Database(fromBase64(saved));
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
  return new SQL.Database();
}

function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = openDatabase();
  }
  return databasePromise;
}

function persist(db: Database): void {
  localStorage.setItem(STORAGE_KEY, toBase64(db.export()));
  // export() resets connection pragmas, so turn foreign keys back on.
  db.run('PRAGMA foreign_keys = ON;');
}

export const database = {
  async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
    const db = await getDatabase();

    if (returnsRows(sql)) {
      const statement = db.prepare(sql);
      try {
        statement.bind(params);
        const rows: Array<Record<string, unknown>> = [];
        while (statement.step()) {
          rows.push(statement.getAsObject());
        }
        return { rows, rowsAffected: 0 };
      } finally {
        statement.free();
      }
    }

    if (params.length === 0) {
      db.exec(sql);
      persist(db);
      return { rows: [], rowsAffected: 0 };
    }

    db.run(sql, params);
    const rowsAffected = db.getRowsModified();
    const insertId = Number(
      db.exec('SELECT last_insert_rowid() AS id;')[0]?.values[0]?.[0] ?? 0,
    );
    persist(db);
    return { rows: [], insertId, rowsAffected };
  },
};
