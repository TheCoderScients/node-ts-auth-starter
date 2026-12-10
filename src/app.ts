import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppConfig } from "./config.js";
import type { NoteRepository, UserRepository } from "./domain/types.js";
import { PasswordHasher } from "./lib/password.js";
import { FailedAttemptLimiter } from "./lib/rateLimiter.js";
import { TokenService } from "./lib/tokens.js";
import { requireAuth } from "./middleware/authenticate.js";
import { errorHandler, notFoundHandler, type Logger } from "./middleware/errors.js";
import { createAuthController } from "./modules/auth/auth.controller.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { AuthService } from "./modules/auth/auth.service.js";
import { createNotesController } from "./modules/notes/notes.controller.js";
import { notesRoutes } from "./modules/notes/notes.routes.js";
import { NotesService } from "./modules/notes/notes.service.js";

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export interface AppDependencies {
  config: AppConfig;
  users: UserRepository;
  notes: NoteRepository;
  /** Throws when a dependency (e.g. the database) is unreachable. */
  healthCheck?: () => Promise<void>;
  logger?: Logger;
  now?: () => number;
}

/** Builds the HTTP app from its dependencies, so tests can swap in in-memory repositories. */
export function createApp(deps: AppDependencies): Express {
  const { config } = deps;
  const auth = new AuthService(
    deps.users,
    new PasswordHasher(config.bcryptRounds),
    new TokenService(config.jwtSecret, config.jwtExpiresInSeconds),
    new FailedAttemptLimiter(LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, deps.now),
  );
  const authenticated = requireAuth(auth);

  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  if (config.corsOrigins.length > 0) app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", async (_req, res) => {
    try {
      await deps.healthCheck?.();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use("/auth", authRoutes(createAuthController(auth), authenticated));
  app.use("/notes", authenticated, notesRoutes(createNotesController(new NotesService(deps.notes))));

  app.use(notFoundHandler);
  app.use(errorHandler(deps.logger ?? console));
  return app;
}
