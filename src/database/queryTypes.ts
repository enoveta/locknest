export type SqlParam = string | number | null;

export type QueryResult = {
  rows: Array<Record<string, unknown>>;
  insertId?: number;
  rowsAffected: number;
};

/** True for statements that read rows (SELECT, WITH, and PRAGMA reads). */
export function returnsRows(sql: string): boolean {
  const statement = sql.trim().toLowerCase();
  if (statement.startsWith('select') || statement.startsWith('with')) {
    return true;
  }
  return statement.startsWith('pragma') && !statement.includes('=');
}
