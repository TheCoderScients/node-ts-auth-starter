import assert from "node:assert/strict";
import { describe, it } from "node:test";
import jwt from "jsonwebtoken";
import { loadConfig } from "../src/config.js";
import { splitStatements } from "../src/db/schema.js";
import { PasswordHasher } from "../src/lib/password.js";
import { FailedAttemptLimiter } from "../src/lib/rateLimiter.js";
import { escapeLike } from "../src/lib/sql.js";
import { TokenService } from "../src/lib/tokens.js";

const SECRET = "unit-test-secret-that-is-long-enough!";

describe("loadConfig", () => {
  it("uses safe development defaults", () => {
    const config = loadConfig({});
    assert.equal(config.nodeEnv, "development");
    assert.equal(config.port, 3000);
    assert.equal(config.jwtExpiresInSeconds, 900);
    assert.equal(config.bcryptRounds, 12);
    assert.deepEqual(config.corsOrigins, []);
    assert.equal(config.databaseUrl, undefined);
    assert.ok(config.jwtSecret.length >= 32);
  });

  it("reads and trims explicit values", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      PORT: "8080",
      JWT_SECRET: ` ${SECRET} `,
      JWT_EXPIRES_IN: "600",
      BCRYPT_ROUNDS: "10",
      CORS_ORIGIN: "https://a.example.com, https://b.example.com,",
      DATABASE_URL: "mysql://u:p@db/app",
    });
    assert.equal(config.port, 8080);
    assert.equal(config.jwtSecret, SECRET);
    assert.equal(config.jwtExpiresInSeconds, 600);
    assert.equal(config.bcryptRounds, 10);
    assert.deepEqual(config.corsOrigins, ["https://a.example.com", "https://b.example.com"]);
    assert.equal(config.databaseUrl, "mysql://u:p@db/app");
  });

  it("refuses to start production without a strong secret", () => {
    assert.throws(() => loadConfig({ NODE_ENV: "production" }), /JWT_SECRET/);
    assert.throws(() => loadConfig({ NODE_ENV: "production", JWT_SECRET: "too-short" }), /JWT_SECRET/);
  });

  it("rejects out-of-range numbers", () => {
    assert.throws(() => loadConfig({ PORT: "70000" }), /PORT/);
    assert.throws(() => loadConfig({ PORT: "abc" }), /PORT/);
    assert.throws(() => loadConfig({ BCRYPT_ROUNDS: "3" }), /BCRYPT_ROUNDS/);
    assert.throws(() => loadConfig({ JWT_EXPIRES_IN: "1.5" }), /JWT_EXPIRES_IN/);
  });
});

describe("FailedAttemptLimiter", () => {
  it("blocks after the limit and reports the remaining wait", () => {
    let now = 0;
    const limiter = new FailedAttemptLimiter(3, 60_000, () => now);
    for (let i = 0; i < 2; i += 1) limiter.recordFailure("k");
    assert.equal(limiter.retryAfterSeconds("k"), 0);
    limiter.recordFailure("k");
    assert.equal(limiter.retryAfterSeconds("k"), 60);
    now = 59_500;
    assert.equal(limiter.retryAfterSeconds("k"), 1, "never reports zero while still blocked");
    now = 60_000;
    assert.equal(limiter.retryAfterSeconds("k"), 0);
  });

  it("tracks keys independently and can reset one", () => {
    const limiter = new FailedAttemptLimiter(1, 60_000);
    limiter.recordFailure("a");
    limiter.recordFailure("b");
    limiter.reset("a");
    assert.equal(limiter.retryAfterSeconds("a"), 0);
    assert.ok(limiter.retryAfterSeconds("b") > 0);
  });

  it("evicts expired windows instead of growing without bound", () => {
    let now = 0;
    const limiter = new FailedAttemptLimiter(5, 1_000, () => now, 3);
    for (const key of ["a", "b", "c"]) limiter.recordFailure(key);
    now = 1_000;
    limiter.recordFailure("d");
    assert.equal(limiter.trackedKeys, 1);
  });
});

describe("TokenService", () => {
  const tokens = new TokenService(SECRET, 60);

  it("round-trips claims", () => {
    const token = tokens.sign({ userId: 42, tokenVersion: 3 });
    assert.deepEqual(tokens.verify(token), { userId: 42, tokenVersion: 3 });
  });

  it("rejects tokens with the wrong algorithm or malformed claims", () => {
    const unsigned = jwt.sign({ ver: 0, sub: "1" }, "", { algorithm: "none" });
    const cases = {
      unsigned,
      stringPayload: jwt.sign("just-a-string", SECRET),
      badSubject: jwt.sign({ ver: 0 }, SECRET, { subject: "abc" }),
      negativeSubject: jwt.sign({ ver: 0 }, SECRET, { subject: "-1" }),
      missingVersion: jwt.sign({}, SECRET, { subject: "1" }),
      fractionalVersion: jwt.sign({ ver: 1.5 }, SECRET, { subject: "1" }),
    };
    for (const [name, token] of Object.entries(cases)) {
      assert.equal(tokens.verify(token), null, name);
    }
  });
});

describe("PasswordHasher", () => {
  it("verifies real hashes and always fails the dummy comparison", async () => {
    const hasher = new PasswordHasher(4);
    const hash = await hasher.hash("p@ssw0rd!");
    assert.equal(await hasher.verify("p@ssw0rd!", hash), true);
    assert.equal(await hasher.verify("wrong", hash), false);
    assert.equal(await hasher.verifyAgainstDummy("anything"), false);
    assert.equal(await hasher.verifyAgainstDummy("anything again"), false, "dummy hash is reused");
  });
});

describe("helpers", () => {
  it("escapeLike treats wildcards literally", () => {
    assert.equal(escapeLike(String.raw`50%_off\now`), String.raw`50\%\_off\\now`);
  });

  it("splitStatements drops comments and blank statements", () => {
    const sql = "-- heading\nCREATE TABLE a (id INT);\n\n  -- note\nCREATE TABLE b (id INT);\r\n;";
    assert.deepEqual(splitStatements(sql), ["CREATE TABLE a (id INT)", "CREATE TABLE b (id INT)"]);
  });
});
