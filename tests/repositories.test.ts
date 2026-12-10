import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Pool } from "mysql2/promise";
import { createPool } from "../src/db/pool.js";
import { applySchema } from "../src/db/schema.js";
import { DuplicateEmailError, type NoteRepository, type UserRepository } from "../src/domain/types.js";
import { InMemoryNoteRepository, InMemoryUserRepository } from "../src/repositories/memory.js";
import { MysqlNoteRepository, MysqlUserRepository } from "../src/repositories/mysql.js";

interface Repositories {
  users: UserRepository;
  notes: NoteRepository;
}

/**
 * The same contract runs against every implementation, so the in-memory repositories used by
 * the API tests are guaranteed to behave like the real MariaDB ones.
 */
function repositoryContract(repos: () => Repositories): void {
  const newUser = (email: string) => repos().users.create({ email, name: "Test", passwordHash: "hash" });

  it("creates and finds users", async () => {
    const created = await newUser("find@example.com");
    assert.equal(created.tokenVersion, 0);
    assert.ok(created.createdAt instanceof Date);
    assert.deepEqual(await repos().users.findById(created.id), created);
    assert.deepEqual(await repos().users.findByEmail("find@example.com"), created);
    assert.equal(await repos().users.findById(created.id + 1000), null);
    assert.equal(await repos().users.findByEmail("missing@example.com"), null);
  });

  it("refuses duplicate emails", async () => {
    await newUser("dup@example.com");
    await assert.rejects(newUser("dup@example.com"), DuplicateEmailError);
  });

  it("bumps the token version when the password changes", async () => {
    const user = await newUser("pw@example.com");
    const updated = await repos().users.updatePassword(user.id, "new-hash");
    assert.equal(updated?.passwordHash, "new-hash");
    assert.equal(updated?.tokenVersion, 1);
    assert.equal(await repos().users.updatePassword(user.id + 1000, "x"), null);
  });

  it("stores, lists, searches, updates and deletes notes", async () => {
    const { notes } = repos();
    const alice = await newUser("alice@example.com");
    const bob = await newUser("bob@example.com");

    const first = await notes.create(alice.id, { title: "100% done", body: "" });
    await notes.create(alice.id, { title: "1000 done", body: "Body with Coffee" });
    await notes.create(alice.id, { title: "Third", body: "" });
    await notes.create(bob.id, { title: "Bob's", body: "coffee" });

    const page = await notes.listByUser(alice.id, { limit: 2, offset: 0 });
    assert.equal(page.total, 3);
    assert.deepEqual(
      page.items.map((n) => n.title),
      ["Third", "1000 done"],
    );
    const secondPage = await notes.listByUser(alice.id, { limit: 2, offset: 2 });
    assert.deepEqual(
      secondPage.items.map((n) => n.title),
      ["100% done"],
    );

    const literal = await notes.listByUser(alice.id, { limit: 10, offset: 0, search: "0%" });
    assert.deepEqual(literal.items.map((n) => n.title), ["100% done"], "% is matched literally");
    const coffee = await notes.listByUser(alice.id, { limit: 10, offset: 0, search: "COFFEE" });
    assert.equal(coffee.total, 1, "search is case-insensitive and scoped to the owner");

    const updated = await notes.update(first.id, { body: "now with body" });
    assert.equal(updated?.title, "100% done");
    assert.equal(updated?.body, "now with body");
    assert.ok(updated && updated.updatedAt.getTime() >= first.updatedAt.getTime());
    assert.equal(await notes.update(first.id + 1000, { title: "x" }), null);

    assert.equal(await notes.delete(first.id), true);
    assert.equal(await notes.delete(first.id), false);
    assert.equal(await notes.findById(first.id), null);
  });
}

describe("in-memory repositories", () => {
  let current: Repositories;
  beforeEach(() => {
    current = { users: new InMemoryUserRepository(), notes: new InMemoryNoteRepository() };
  });
  repositoryContract(() => current);
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe("MariaDB repositories", { skip: databaseUrl ? false : "TEST_DATABASE_URL is not set" }, () => {
  let pool: Pool;
  let current: Repositories;

  before(async () => {
    pool = createPool(databaseUrl!);
    const applied = await applySchema(pool);
    assert.ok(applied.includes("001_init.sql"));
    await applySchema(pool); // idempotent: a second run must not fail
    current = { users: new MysqlUserRepository(pool), notes: new MysqlNoteRepository(pool) };
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM notes");
    await pool.query("DELETE FROM users");
  });
  after(() => pool?.end());

  repositoryContract(() => current);
});
