import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { NoteRepository } from "../src/domain/types.js";
import { InMemoryNoteRepository } from "../src/repositories/memory.js";
import { registerUser, startApi, type TestApi } from "./helpers.js";

let api: TestApi;
let token: string;

beforeEach(async () => {
  api = await startApi();
  ({ token } = await registerUser(api));
});
afterEach(() => api.close());

const createNote = async (title: string, body = "", as = token) => {
  const res = await api.request("POST", "/notes", { token: as, body: { title, body } });
  assert.equal(res.status, 201);
  return res.body.data as { id: number; title: string; body: string };
};

describe("/notes", () => {
  it("requires authentication", async () => {
    const res = await api.request("GET", "/notes");
    assert.equal(res.status, 401);
  });

  it("creates, reads, updates and deletes a note", async () => {
    const created = await createNote("  Groceries  ", "milk, eggs");
    assert.equal(created.title, "Groceries");
    assert.equal((created as Record<string, unknown>).userId, undefined, "owner id is not exposed");

    const read = await api.request("GET", `/notes/${created.id}`, { token });
    assert.equal(read.status, 200);
    assert.equal(read.body.data.body, "milk, eggs");

    const updated = await api.request("PATCH", `/notes/${created.id}`, { token, body: { title: "Shopping" } });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.title, "Shopping");
    assert.equal(updated.body.data.body, "milk, eggs", "untouched fields are kept");

    const removed = await api.request("DELETE", `/notes/${created.id}`, { token });
    assert.equal(removed.status, 204);
    assert.equal((await api.request("GET", `/notes/${created.id}`, { token })).status, 404);
  });

  it("defaults the body to an empty string", async () => {
    const res = await api.request("POST", "/notes", { token, body: { title: "Title only" } });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.body, "");
  });

  it("paginates newest first and reports totals", async () => {
    for (let i = 1; i <= 5; i += 1) await createNote(`Note ${i}`);
    const res = await api.request("GET", "/notes?page=2&limit=2", { token });
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.data.map((n: { title: string }) => n.title),
      ["Note 3", "Note 2"],
    );
    assert.deepEqual(res.body.meta, { page: 2, limit: 2, total: 5, totalPages: 3 });
  });

  it("searches title and body, case-insensitively", async () => {
    await createNote("Meeting notes", "Discuss budget");
    await createNote("Shopping", "Buy a BUDGET planner");
    await createNote("Holiday", "Beach");
    const res = await api.request("GET", "/notes?search=budget", { token });
    assert.equal(res.body.meta.total, 2);

    const blank = await api.request("GET", "/notes?search=", { token });
    assert.equal(blank.body.meta.total, 3, "an empty search returns everything");
  });

  it("hides other users' notes behind a 404", async () => {
    const mine = await createNote("Private");
    const other = await registerUser(api);

    const list = await api.request("GET", "/notes", { token: other.token });
    assert.equal(list.body.meta.total, 0);
    for (const [method, body] of [
      ["GET", undefined],
      ["PATCH", { title: "hacked" }],
      ["DELETE", undefined],
    ] as const) {
      const res = await api.request(method, `/notes/${mine.id}`, { token: other.token, body });
      assert.equal(res.status, 404, method);
    }
    const stillMine = await api.request("GET", `/notes/${mine.id}`, { token });
    assert.equal(stillMine.body.data.title, "Private");
  });

  it("validates ids, queries and bodies", async () => {
    const cases: Array<[string, string, unknown]> = [
      ["GET", "/notes/abc", undefined],
      ["GET", "/notes/0", undefined],
      ["GET", "/notes?limit=500", undefined],
      ["GET", "/notes?unknown=1", undefined],
      ["POST", "/notes", { title: "" }],
      ["PATCH", "/notes/1", {}],
    ];
    for (const [method, path, body] of cases) {
      const res = await api.request(method, path, { token, body });
      assert.equal(res.status, 400, `${method} ${path}`);
      assert.equal(res.body.error.code, "validation_error");
    }
  });

  it("returns 404 when the note vanishes between the ownership check and the update", async () => {
    await api.close();
    const notes = new InMemoryNoteRepository();
    const racing: NoteRepository = {
      findById: (id) => notes.findById(id),
      listByUser: (userId, options) => notes.listByUser(userId, options),
      create: (userId, input) => notes.create(userId, input),
      update: async () => null,
      delete: (id) => notes.delete(id),
    };
    api = await startApi({ notes: racing });
    ({ token } = await registerUser(api));
    const note = await createNote("Soon gone");
    const res = await api.request("PATCH", `/notes/${note.id}`, { token, body: { title: "x" } });
    assert.equal(res.status, 404);
  });
});
