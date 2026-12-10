import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createPool } from "./db/pool.js";
import { MysqlNoteRepository, MysqlUserRepository } from "./repositories/mysql.js";

const config = loadConfig();
if (!config.databaseUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const pool = createPool(config.databaseUrl);
const app = createApp({
  config,
  users: new MysqlUserRepository(pool),
  notes: new MysqlNoteRepository(pool),
  healthCheck: async () => {
    await pool.query("SELECT 1");
  },
});

const server = app.listen(config.port, () => {
  console.log(`API listening on port ${config.port} (${config.nodeEnv})`);
});

function shutdown(signal: NodeJS.Signals): void {
  console.log(`${signal} received, closing connections`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
