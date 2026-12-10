import type { Request, Response } from "express";
import { validate } from "../../lib/validation.js";
import { currentUser } from "../../middleware/authenticate.js";
import { changePasswordSchema, loginSchema, registerSchema } from "./auth.schemas.js";
import type { AuthService } from "./auth.service.js";

export function createAuthController(auth: AuthService) {
  return {
    async register(req: Request, res: Response): Promise<void> {
      const input = validate(registerSchema, req.body);
      res.status(201).json(await auth.register(input));
    },

    async login(req: Request, res: Response): Promise<void> {
      const input = validate(loginSchema, req.body);
      res.json(await auth.login(input));
    },

    me(_req: Request, res: Response): void {
      res.json({ user: currentUser(res) });
    },

    async changePassword(req: Request, res: Response): Promise<void> {
      const input = validate(changePasswordSchema, req.body);
      res.json(await auth.changePassword(currentUser(res).id, input));
    },
  };
}

export type AuthController = ReturnType<typeof createAuthController>;
