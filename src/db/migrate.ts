import { loadConfig } from "../config.js";
import { createPool } from "./pool.js";
import { applySchema } from "./schema.js";

const { databaseUrl } = loadConfig();
if (!databaseUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const files = await applySchema(pool);
  console.log(`Applied ${files.length} schema file(s): ${files.join(", ")}`);
} finally {
  await pool.end();
}
