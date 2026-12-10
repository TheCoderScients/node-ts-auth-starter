import {
  DuplicateEmailError,
  type ListOptions,
  type NewUser,
  type Note,
  type NoteInput,
  type NotePatch,
  type NoteRepository,
  type Page,
  type User,
  type UserRepository,
} from "../domain/types.js";

/** In-memory implementations used by the test suite and for quick local experiments. */
export class InMemoryUserRepository implements UserRepository {
  readonly #users = new Map<number, User>();
  #nextId = 1;

  async findById(id: number): Promise<User | null> {
    const user = this.#users.get(id);
    return user ? { ...user } : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    for (const user of this.#users.values()) {
      if (user.email === email) return { ...user };
    }
    return null;
  }

  async create(input: NewUser): Promise<User> {
    if (await this.findByEmail(input.email)) throw new DuplicateEmailError();
    const user: User = { ...input, id: this.#nextId++, tokenVersion: 0, createdAt: new Date() };
    this.#users.set(user.id, user);
    return { ...user };
  }

  async updatePassword(id: number, passwordHash: string): Promise<User | null> {
    const user = this.#users.get(id);
    if (!user) return null;
    user.passwordHash = passwordHash;
    user.tokenVersion += 1;
    return { ...user };
  }
}

export class InMemoryNoteRepository implements NoteRepository {
  readonly #notes = new Map<number, Note>();
  #nextId = 1;

  async findById(id: number): Promise<Note | null> {
    const note = this.#notes.get(id);
    return note ? { ...note } : null;
  }

  async listByUser(userId: number, { limit, offset, search }: ListOptions): Promise<Page<Note>> {
    const needle = search?.toLowerCase();
    const matches = [...this.#notes.values()]
      .filter((note) => note.userId === userId)
      .filter(
        (note) =>
          !needle || note.title.toLowerCase().includes(needle) || note.body.toLowerCase().includes(needle),
      )
      .sort((a, b) => b.id - a.id);
    return {
      items: matches.slice(offset, offset + limit).map((note) => ({ ...note })),
      total: matches.length,
    };
  }

  async create(userId: number, input: NoteInput): Promise<Note> {
    const now = new Date();
    const note: Note = { ...input, id: this.#nextId++, userId, createdAt: now, updatedAt: now };
    this.#notes.set(note.id, note);
    return { ...note };
  }

  async update(id: number, patch: NotePatch): Promise<Note | null> {
    const note = this.#notes.get(id);
    if (!note) return null;
    note.title = patch.title ?? note.title;
    note.body = patch.body ?? note.body;
    note.updatedAt = new Date();
    return { ...note };
  }

  async delete(id: number): Promise<boolean> {
    return this.#notes.delete(id);
  }
}
