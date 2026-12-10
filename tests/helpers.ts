import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createApp, type AppDependencies } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { InMemoryNoteRepository, InMemoryUserRepository } from "../src/repositories/memory.js";

export const TEST_CONFIG: AppConfig = {
  nodeEnv: "test",
  port: 0,
  jwtSecret: "test-secret-that-is-definitely-long-enough",
  jwtExpiresInSeconds: 900,
  bcryptRounds: 4,
  corsOrigins: [],
  databaseUrl: undefined,
};

export interface ApiResponse {
  status: number;
  headers: Headers;
  body: any;
}

export interface RequestOptions {
  body?: unknown;
  rawBody?: string;
  token?: string;
  headers?: Record<string, string>;
}

export interface TestApi {
  request(method: string, path: string, options?: RequestOptions): Promise<ApiResponse>;
  close(): Promise<void>;
}

/** Starts the real Express app on a random port, backed by in-memory repositories. */
export async function startApi(overrides: Partial<AppDependencies> = {}): Promise<TestApi> {
  const server = createApp({
    config: TEST_CONFIG,
    users: new InMemoryUserRepository(),
    notes: new InMemoryNoteRepository(),
    logger: { error: () => undefined },
    ...overrides,
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  return {
    async request(method, path, { body, rawBody, token, headers = {} } = {}) {
      const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: {
          ...(payload === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: payload,
      });
      const text = await response.text();
      return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : undefined };
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}

let counter = 0;

/** Registers a fresh user and returns its token and credentials. */
export async function registerUser(api: TestApi, overrides: Partial<{ email: string; name: string; password: string }> = {}) {
  counter += 1;
  const credentials = {
    email: `user${counter}@example.com`,
    name: `User ${counter}`,
    password: "correct-horse-battery",
    ...overrides,
  };
  const response = await api.request("POST", "/auth/register", { body: credentials });
  if (response.status !== 201) throw new Error(`register failed: ${JSON.stringify(response.body)}`);
  return { ...credentials, token: response.body.accessToken as string, id: response.body.user.id as number };
}
