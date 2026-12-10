import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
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
import { escapeLike } from "../lib/sql.js";

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  token_version: number;
  created_at: Date;
}

interface NoteRow extends RowDataPacket {
  id: number;
  user_id: number;
  title: string;
  body: string;
  created_at: Date;
  updated_at: Date;
}

interface CountRow extends RowDataPacket {
  total: number | string;
}

const USER_COLUMNS = "id, email, name, password_hash, token_version, created_at";
const NOTE_COLUMNS = "id, user_id, title, body, created_at, updated_at";

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  passwordHash: row.password_hash,
  tokenVersion: row.token_version,
  createdAt: row.created_at,
});

const toNote = (row: NoteRow): Note => ({
  id: row.id,
  userId: row.user_id,
  title: row.title,
  body: row.body,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ER_DUP_ENTRY";
}

/** Every query is parameterized; values never reach the SQL text. */
export class MysqlUserRepository implements UserRepository {
  constructor(private readonly pool: Pool) {}

  async findById(id: number): Promise<User | null> {
    const [rows] = await this.pool.query<UserRow[]>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const [rows] = await this.pool.query<UserRow[]>(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`, [email]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  async create(input: NewUser): Promise<User> {
    let insertId: number;
    try {
      const [result] = await this.pool.query<ResultSetHeader>(
        "INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)",
        [input.email, input.name, input.passwordHash],
      );
      insertId = result.insertId;
    } catch (error) {
      if (isDuplicateKey(error)) throw new DuplicateEmailError();
      throw error;
    }
    return this.#mustFind(insertId);
  }

  async updatePassword(id: number, passwordHash: string): Promise<User | null> {
    const [result] = await this.pool.query<ResultSetHeader>(
      "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
      [passwordHash, id],
    );
    return result.affectedRows === 0 ? null : this.findById(id);
  }

  async #mustFind(id: number): Promise<User> {
    const user = await this.findById(id);
    if (!user) throw new Error(`User ${id} disappeared right after insert`);
    return user;
  }
}

export class MysqlNoteRepository implements NoteRepository {
  constructor(private readonly pool: Pool) {}

  async findById(id: number): Promise<Note | null> {
    const [rows] = await this.pool.query<NoteRow[]>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ?`, [id]);
    return rows[0] ? toNote(rows[0]) : null;
  }

  async listByUser(userId: number, { limit, offset, search }: ListOptions): Promise<Page<Note>> {
    const conditions = ["user_id = ?"];
    const params: unknown[] = [userId];
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push("(title LIKE ? OR body LIKE ?)");
      params.push(pattern, pattern);
    }
    const where = conditions.join(" AND ");

    const [rows] = await this.pool.query<NoteRow[]>(
      `SELECT ${NOTE_COLUMNS} FROM notes WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const [counts] = await this.pool.query<CountRow[]>(`SELECT COUNT(*) AS total FROM notes WHERE ${where}`, params);
    return { items: rows.map(toNote), total: Number(counts[0]?.total ?? 0) };
  }

  async create(userId: number, input: NoteInput): Promise<Note> {
    const [result] = await this.pool.query<ResultSetHeader>(
      "INSERT INTO notes (user_id, title, body) VALUES (?, ?, ?)",
      [userId, input.title, input.body],
    );
    const note = await this.findById(result.insertId);
    if (!note) throw new Error(`Note ${result.insertId} disappeared right after insert`);
    return note;
  }

  async update(id: number, patch: NotePatch): Promise<Note | null> {
    const [result] = await this.pool.query<ResultSetHeader>(
      `UPDATE notes
          SET title = COALESCE(?, title), body = COALESCE(?, body), updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [patch.title ?? null, patch.body ?? null, id],
    );
    return result.affectedRows === 0 ? null : this.findById(id);
  }

  async delete(id: number): Promise<boolean> {
    const [result] = await this.pool.query<ResultSetHeader>("DELETE FROM notes WHERE id = ?", [id]);
    return result.affectedRows > 0;
  }
}
