import mysql, { type Pool } from "mysql2/promise";

export function createPool(databaseUrl: string): Pool {
  return mysql.createPool({
    uri: databaseUrl,
    connectionLimit: 10,
    waitForConnections: true,
    timezone: "Z",
  });
}
