import * as SQLite from 'expo-sqlite';
import { returnsRows, type QueryResult, type SqlParam } from './queryTypes';

// expo-sqlite is bundled in Expo Go and in the LockNest APK, so one
// implementation serves both.
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('locknest.db');
  }
  return databasePromise;
}

export const database = {
  async execute(sql: string, params: SqlParam[] = []): Promise<QueryResult> {
    const db = await getDatabase();

    if (returnsRows(sql)) {
      const rows = await db.getAllAsync<Record<string, unknown>>(sql, params);
      return { rows, rowsAffected: 0 };
    }

    if (params.length === 0) {
      // Schema scripts and PRAGMA writes can hold several statements.
      await db.execAsync(sql);
      return { rows: [], rowsAffected: 0 };
    }

    const result = await db.runAsync(sql, params);
    return {
      rows: [],
      insertId: result.lastInsertRowId,
      rowsAffected: result.changes,
    };
  },
};
