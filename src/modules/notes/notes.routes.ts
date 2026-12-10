import express, { type Router } from "express";
import type { NotesController } from "./notes.controller.js";

export function notesRoutes(controller: NotesController): Router {
  const router = express.Router();
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.get("/:id", controller.get);
  router.patch("/:id", controller.update);
  router.delete("/:id", controller.remove);
  return router;
}
