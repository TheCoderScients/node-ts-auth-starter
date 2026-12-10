export interface AppConfig {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptRounds: number;
  corsOrigins: string[];
  databaseUrl: string | undefined;
}

const DEV_JWT_SECRET = "dev-only-insecure-secret-do-not-use-in-production";
const MIN_SECRET_LENGTH = 32;

function readInt(name: string, raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

/** Reads and validates configuration once at startup so a bad deploy fails fast. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV?.trim() || "development";
  const isProduction = nodeEnv === "production";

  const jwtSecret = env.JWT_SECRET?.trim() || (isProduction ? "" : DEV_JWT_SECRET);
  if (jwtSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters long`);
  }

  return {
    nodeEnv,
    port: readInt("PORT", env.PORT, 3000, 1, 65535),
    jwtSecret,
    jwtExpiresInSeconds: readInt("JWT_EXPIRES_IN", env.JWT_EXPIRES_IN, 900, 60, 86_400),
    bcryptRounds: readInt("BCRYPT_ROUNDS", env.BCRYPT_ROUNDS, 12, 4, 15),
    corsOrigins: (env.CORS_ORIGIN ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    databaseUrl: env.DATABASE_URL?.trim() || undefined,
  };
}
