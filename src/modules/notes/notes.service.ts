import type { Note, NoteInput, NotePatch, NoteRepository } from "../../domain/types.js";
import { notFound } from "../../lib/errors.js";
import type { ListNotesQuery } from "./notes.schemas.js";

export type NoteDto = Omit<Note, "userId">;

export interface NoteList {
  data: NoteDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

const toDto = ({ userId: _owner, ...note }: Note): NoteDto => note;

export class NotesService {
  constructor(private readonly notes: NoteRepository) {}

  async list(userId: number, { page, limit, search }: ListNotesQuery): Promise<NoteList> {
    const { items, total } = await this.notes.listByUser(userId, {
      limit,
      offset: (page - 1) * limit,
      search: search || undefined,
    });
    return { data: items.map(toDto), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async create(userId: number, input: NoteInput): Promise<NoteDto> {
    return toDto(await this.notes.create(userId, input));
  }

  async get(userId: number, id: number): Promise<NoteDto> {
    return toDto(await this.#findOwned(userId, id));
  }

  async update(userId: number, id: number, patch: NotePatch): Promise<NoteDto> {
    await this.#findOwned(userId, id);
    const updated = await this.notes.update(id, patch);
    if (!updated) throw notFound("Note not found");
    return toDto(updated);
  }

  async delete(userId: number, id: number): Promise<void> {
    await this.#findOwned(userId, id);
    await this.notes.delete(id);
  }

  /** Someone else's note answers 404, not 403, so ids of other users cannot be probed. */
  async #findOwned(userId: number, id: number): Promise<Note> {
    const note = await this.notes.findById(id);
    if (note?.userId !== userId) throw notFound("Note not found");
    return note;
  }
}
