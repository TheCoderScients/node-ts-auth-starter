import type { RequestHandler, Response } from "express";
import type { PublicUser } from "../domain/types.js";
import { unauthorized } from "../lib/errors.js";
import type { AuthService } from "../modules/auth/auth.service.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      user?: PublicUser;
    }
  }
}

export function requireAuth(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    res.locals.user = await auth.authenticate(req.get("authorization"));
    next();
  };
}

export function currentUser(res: Response): PublicUser {
  const { user } = res.locals;
  if (!user) throw unauthorized();
  return user;
}
