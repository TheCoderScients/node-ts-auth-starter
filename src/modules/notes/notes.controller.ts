import type { Request, Response } from "express";
import { validate } from "../../lib/validation.js";
import { currentUser } from "../../middleware/authenticate.js";
import { createNoteSchema, listNotesSchema, noteIdSchema, updateNoteSchema } from "./notes.schemas.js";
import type { NotesService } from "./notes.service.js";

export function createNotesController(notes: NotesService) {
  return {
    async list(req: Request, res: Response): Promise<void> {
      const query = validate(listNotesSchema, req.query);
      res.json(await notes.list(currentUser(res).id, query));
    },

    async create(req: Request, res: Response): Promise<void> {
      const input = validate(createNoteSchema, req.body);
      res.status(201).json({ data: await notes.create(currentUser(res).id, input) });
    },

    async get(req: Request, res: Response): Promise<void> {
      const id = validate(noteIdSchema, req.params.id);
      res.json({ data: await notes.get(currentUser(res).id, id) });
    },

    async update(req: Request, res: Response): Promise<void> {
      const id = validate(noteIdSchema, req.params.id);
      const patch = validate(updateNoteSchema, req.body);
      res.json({ data: await notes.update(currentUser(res).id, id, patch) });
    },

    async remove(req: Request, res: Response): Promise<void> {
      const id = validate(noteIdSchema, req.params.id);
      await notes.delete(currentUser(res).id, id);
      res.status(204).end();
    },
  };
}

export type NotesController = ReturnType<typeof createNotesController>;
