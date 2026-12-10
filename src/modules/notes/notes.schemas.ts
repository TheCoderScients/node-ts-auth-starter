import Joi from "joi";
import type { NoteInput, NotePatch } from "../../domain/types.js";

export interface ListNotesQuery {
  page: number;
  limit: number;
  search?: string;
}

const title = Joi.string().trim().min(1).max(200);
const body = Joi.string().max(10_000).allow("");

export const noteIdSchema = Joi.number().integer().min(1).max(4_294_967_295).required().label("id");

export const listNotesSchema = Joi.object<ListNotesQuery>({
  page: Joi.number().integer().min(1).max(10_000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  search: Joi.string().trim().max(100).allow(""),
});

export const createNoteSchema = Joi.object<NoteInput>({
  title: title.required(),
  body: body.default(""),
}).required();

export const updateNoteSchema = Joi.object<NotePatch>({ title, body }).min(1).required();
