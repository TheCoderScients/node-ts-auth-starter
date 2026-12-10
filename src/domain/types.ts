export interface User {
  id: number;
  email: string;
  name: string;
  passwordHash: string;
  tokenVersion: number;
  createdAt: Date;
}

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  createdAt: Date;
}

export interface Note {
  id: number;
  userId: number;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
}

export interface NoteInput {
  title: string;
  body: string;
}

export type NotePatch = Partial<NoteInput>;

export interface ListOptions {
  limit: number;
  offset: number;
  search?: string | undefined;
}

export interface Page<T> {
  items: T[];
  total: number;
}

/** Raised by repositories when the unique email constraint is violated. */
export class DuplicateEmailError extends Error {
  constructor() {
    super("Email is already registered");
    this.name = "DuplicateEmailError";
  }
}

export interface UserRepository {
  findById(id: number): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(user: NewUser): Promise<User>;
  /** Stores a new hash and increments the token version. Returns null when the user is gone. */
  updatePassword(id: number, passwordHash: string): Promise<User | null>;
}

export interface NoteRepository {
  findById(id: number): Promise<Note | null>;
  listByUser(userId: number, options: ListOptions): Promise<Page<Note>>;
  create(userId: number, input: NoteInput): Promise<Note>;
  update(id: number, patch: NotePatch): Promise<Note | null>;
  delete(id: number): Promise<boolean>;
}

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}
