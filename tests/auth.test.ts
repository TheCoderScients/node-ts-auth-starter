import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import jwt from "jsonwebtoken";
import { LOGIN_MAX_FAILURES } from "../src/app.js";
import { TEST_CONFIG, registerUser, startApi, type TestApi } from "./helpers.js";

let api: TestApi;
beforeEach(async () => {
  api = await startApi();
});
afterEach(() => api.close());

describe("POST /auth/register", () => {
  it("creates the user, normalizes the email and returns a usable token", async () => {
    const res = await api.request("POST", "/auth/register", {
      body: { email: "  Alice@Example.COM ", name: " Alice ", password: "s3cure-password" },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, "alice@example.com");
    assert.equal(res.body.user.name, "Alice");
    assert.equal(res.body.tokenType, "Bearer");
    assert.equal(res.body.expiresIn, 900);
    assert.equal(res.body.user.passwordHash, undefined, "hash must never leave the server");

    const me = await api.request("GET", "/auth/me", { token: res.body.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, "alice@example.com");
  });

  it("rejects a duplicate email regardless of letter case", async () => {
    await registerUser(api, { email: "bob@example.com" });
    const res = await api.request("POST", "/auth/register", {
      body: { email: "BOB@example.com", name: "Bob", password: "another-password" },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "conflict");
  });

  it("reports every invalid field at once", async () => {
    const res = await api.request("POST", "/auth/register", {
      body: { email: "not-an-email", name: "", password: "short", extra: true },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "validation_error");
    const fields = res.body.error.details.map((d: { field: string }) => d.field).sort();
    assert.deepEqual(fields, ["email", "extra", "name", "password"]);
  });

  it("rejects passwords longer than bcrypt can hash (72 bytes)", async () => {
    const res = await api.request("POST", "/auth/register", {
      body: { email: "long@example.com", name: "Long", password: "é".repeat(37) },
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error.details[0].message, /72 bytes/);
  });

  it("rejects a missing body", async () => {
    const res = await api.request("POST", "/auth/register");
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "validation_error");
  });
});

describe("POST /auth/login", () => {
  it("returns a token for valid credentials", async () => {
    const user = await registerUser(api);
    const res = await api.request("POST", "/auth/login", {
      body: { email: user.email.toUpperCase(), password: user.password },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.id, user.id);
    assert.ok(res.body.accessToken);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const user = await registerUser(api);
    const wrongPassword = await api.request("POST", "/auth/login", {
      body: { email: user.email, password: "wrong-password" },
    });
    const unknownEmail = await api.request("POST", "/auth/login", {
      body: { email: "nobody@example.com", password: "wrong-password" },
    });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword.body, unknownEmail.body);
    assert.equal(wrongPassword.body.error.code, "invalid_credentials");
  });

  it(`locks an email after ${LOGIN_MAX_FAILURES} failures, even for the right password`, async () => {
    const user = await registerUser(api);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      const res = await api.request("POST", "/auth/login", { body: { email: user.email, password: "nope-nope" } });
      assert.equal(res.status, 401);
    }
    const blocked = await api.request("POST", "/auth/login", {
      body: { email: user.email, password: user.password },
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, "too_many_requests");
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  });

  it("clears the failure counter after a successful login", async () => {
    const user = await registerUser(api);
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i += 1) {
      await api.request("POST", "/auth/login", { body: { email: user.email, password: "nope-nope" } });
    }
    const ok = await api.request("POST", "/auth/login", { body: { email: user.email, password: user.password } });
    assert.equal(ok.status, 200);
    const again = await api.request("POST", "/auth/login", { body: { email: user.email, password: "nope-nope" } });
    assert.equal(again.status, 401, "a fresh window must start after success");
  });

  it("unblocks the email once the window has passed", async () => {
    let now = Date.now();
    await api.close();
    api = await startApi({ now: () => now });
    const user = await registerUser(api);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      await api.request("POST", "/auth/login", { body: { email: user.email, password: "nope-nope" } });
    }
    now += 15 * 60 * 1000 + 1;
    const res = await api.request("POST", "/auth/login", { body: { email: user.email, password: user.password } });
    assert.equal(res.status, 200);
  });
});

describe("GET /auth/me", () => {
  const sign = (payload: object, options: jwt.SignOptions = {}, secret = TEST_CONFIG.jwtSecret) =>
    jwt.sign(payload, secret, { algorithm: "HS256", ...options });

  it("requires a bearer token", async () => {
    for (const authorization of [undefined, "Basic abc", "Bearer", "Bearer a b"]) {
      const res = await api.request("GET", "/auth/me", { headers: authorization ? { authorization } : {} });
      assert.equal(res.status, 401, `header: ${authorization}`);
      assert.equal(res.body.error.code, "unauthorized");
    }
  });

  it("rejects forged, expired and orphaned tokens", async () => {
    const user = await registerUser(api);
    const tokens = {
      wrongSecret: sign({ ver: 0 }, { subject: String(user.id) }, "another-secret-that-is-long-enough!!"),
      expired: sign({ ver: 0, exp: Math.floor(Date.now() / 1000) - 10 }, { subject: String(user.id) }),
      unknownUser: sign({ ver: 0 }, { subject: "999" }),
      staleVersion: sign({ ver: 7 }, { subject: String(user.id) }),
      garbage: "not.a.jwt",
    };
    for (const [name, token] of Object.entries(tokens)) {
      const res = await api.request("GET", "/auth/me", { token });
      assert.equal(res.status, 401, name);
      assert.equal(res.body.error.message, "Invalid or expired token", name);
    }
  });
});

describe("POST /auth/change-password", () => {
  it("changes the password and revokes tokens issued before", async () => {
    const user = await registerUser(api);
    const res = await api.request("POST", "/auth/change-password", {
      token: user.token,
      body: { currentPassword: user.password, newPassword: "brand-new-password" },
    });
    assert.equal(res.status, 200);

    assert.equal((await api.request("GET", "/auth/me", { token: user.token })).status, 401, "old token revoked");
    assert.equal((await api.request("GET", "/auth/me", { token: res.body.accessToken })).status, 200);

    const oldLogin = await api.request("POST", "/auth/login", { body: { email: user.email, password: user.password } });
    assert.equal(oldLogin.status, 401);
    const newLogin = await api.request("POST", "/auth/login", {
      body: { email: user.email, password: "brand-new-password" },
    });
    assert.equal(newLogin.status, 200);
  });

  it("rejects a wrong current password", async () => {
    const user = await registerUser(api);
    const res = await api.request("POST", "/auth/change-password", {
      token: user.token,
      body: { currentPassword: "not-my-password", newPassword: "brand-new-password" },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "invalid_current_password");
  });

  it("rejects reusing the current password", async () => {
    const user = await registerUser(api);
    const res = await api.request("POST", "/auth/change-password", {
      token: user.token,
      body: { currentPassword: user.password, newPassword: user.password },
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error.details[0].message, /different/);
  });

  it("requires authentication", async () => {
    const res = await api.request("POST", "/auth/change-password", {
      body: { currentPassword: "whatever-1", newPassword: "whatever-2" },
    });
    assert.equal(res.status, 401);
  });
});
