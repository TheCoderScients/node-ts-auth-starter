import express, { type RequestHandler, type Router } from "express";
import type { AuthController } from "./auth.controller.js";

export function authRoutes(controller: AuthController, requireAuth: RequestHandler): Router {
  const router = express.Router();
  router.post("/register", controller.register);
  router.post("/login", controller.login);
  router.get("/me", requireAuth, controller.me);
  router.post("/change-password", requireAuth, controller.changePassword);
  return router;
}
