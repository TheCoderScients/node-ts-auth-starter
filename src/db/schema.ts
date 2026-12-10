import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "mysql2/promise";

/** dist/src/db/schema.js -> <project root>/sql/ (same layout inside the Docker image). */
const DEFAULT_SQL_DIR = new URL("../../../sql/", import.meta.url);

/** Splits a SQL file into statements, dropping full-line `--` comments. */
export function splitStatements(sql: string): string[] {
  return sql
    .replaceAll(/^\s*--.*$/gm, "")
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/** Applies every sql/*.sql file in name order. Files must be idempotent (IF NOT EXISTS). */
export async function applySchema(pool: Pool, directory: URL = DEFAULT_SQL_DIR): Promise<string[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = await readFile(new URL(file, directory), "utf8");
    for (const statement of splitStatements(sql)) {
      await pool.query(statement);
    }
  }
  return files;
}
