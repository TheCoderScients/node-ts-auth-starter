import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UserRepository } from "../src/domain/types.js";
import { TEST_CONFIG, startApi } from "./helpers.js";

describe("app", () => {
  it("reports healthy when the health check passes", async () => {
    const api = await startApi({ healthCheck: async () => undefined });
    try {
      const res = await api.request("GET", "/health");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { status: "ok" });
    } finally {
      await api.close();
    }
  });

  it("reports 503 when a dependency is down", async () => {
    const api = await startApi({
      healthCheck: async () => {
        throw new Error("database unreachable");
      },
    });
    try {
      const res = await api.request("GET", "/health");
      assert.equal(res.status, 503);
      assert.deepEqual(res.body, { status: "unavailable" });
    } finally {
      await api.close();
    }
  });

  it("sets security headers and hides the framework", async () => {
    const api = await startApi();
    try {
      const res = await api.request("GET", "/health");
      assert.equal(res.headers.get("x-powered-by"), null);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("access-control-allow-origin"), null, "CORS is off by default");
    } finally {
      await api.close();
    }
  });

  it("allows only configured CORS origins", async () => {
    const api = await startApi({ config: { ...TEST_CONFIG, corsOrigins: ["https://app.example.com"] } });
    try {
      const allowed = await api.request("GET", "/health", { headers: { origin: "https://app.example.com" } });
      assert.equal(allowed.headers.get("access-control-allow-origin"), "https://app.example.com");
      const denied = await api.request("GET", "/health", { headers: { origin: "https://evil.example.com" } });
      assert.equal(denied.headers.get("access-control-allow-origin"), null);
    } finally {
      await api.close();
    }
  });

  it("answers unknown routes with a JSON 404", async () => {
    const api = await startApi();
    try {
      const res = await api.request("GET", "/nope");
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "not_found");
    } finally {
      await api.close();
    }
  });

  it("rejects malformed and oversized JSON", async () => {
    const api = await startApi();
    try {
      const malformed = await api.request("POST", "/auth/login", { rawBody: "{oops" });
      assert.equal(malformed.status, 400);
      assert.equal(malformed.body.error.code, "invalid_json");

      const huge = await api.request("POST", "/auth/login", { rawBody: JSON.stringify({ x: "a".repeat(200_000) }) });
      assert.equal(huge.status, 413);
      assert.equal(huge.body.error.code, "payload_too_large");
    } finally {
      await api.close();
    }
  });

  it("logs unexpected errors but never leaks their details", async () => {
    const logged: unknown[] = [];
    const failing: UserRepository = {
      findById: async () => null,
      findByEmail: async () => {
        throw new Error("connection reset by peer");
      },
      create: async () => {
        throw new Error("disk full");
      },
      updatePassword: async () => null,
    };
    const api = await startApi({ users: failing, logger: { error: (e: unknown) => logged.push(e) } });
    try {
      const login = await api.request("POST", "/auth/login", {
        body: { email: "a@example.com", password: "whatever" },
      });
      assert.equal(login.status, 500);
      assert.deepEqual(login.body, { error: { code: "internal_error", message: "Something went wrong" } });

      const register = await api.request("POST", "/auth/register", {
        body: { email: "a@example.com", name: "A", password: "whatever-123" },
      });
      assert.equal(register.status, 500);
      assert.equal(logged.length, 2);
    } finally {
      await api.close();
    }
  });
});
