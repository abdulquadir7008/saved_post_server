import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createTestDb } from "./helpers.js";
import type { Db } from "../db/client.js";

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await createTestDb();
  app = createApp(db);
});

function req(path: string, init: RequestInit & { userId?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.userId) headers.set("x-user-id", init.userId);
  return app.request(`http://localhost${path}`, { ...init, headers });
}

async function json<T = unknown>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

type PostDto = { id: string; hasSaved: boolean; savesCount: number };
type PageDto = { items: PostDto[]; nextCursor: string | null };

describe("authorization boundary", () => {
  it("401s an unauthenticated request", async () => {
    const res = await req("/courses/c_1/posts");
    expect(res.status).toBe(401);
  });

  it("401s a request from an unknown user id", async () => {
    const res = await req("/courses/c_1/posts", { userId: "ghost" });
    expect(res.status).toBe(401);
  });

  it("403s a student reading a course they are not enrolled in", async () => {
    const res = await req("/courses/c_1/posts", { userId: "u_student_out" });
    expect(res.status).toBe(403);
  });

  it("403s a student saving a post in a course they are not enrolled in", async () => {
    const res = await req("/posts/post_1/save", { method: "POST", userId: "u_student_out" });
    expect(res.status).toBe(403);
  });

  it("404s a request for a post that does not exist", async () => {
    const res = await req("/posts/does-not-exist", { userId: "u_student_in" });
    expect(res.status).toBe(404);
  });

  it("404s a request for a course that does not exist", async () => {
    const res = await req("/courses/does-not-exist/posts", { userId: "u_student_in" });
    expect(res.status).toBe(404);
  });

  it("lets a moderator read a course they are not enrolled in", async () => {
    const res = await req("/courses/c_1/posts", { userId: "u_mod" });
    expect(res.status).toBe(200);
  });

  it("never returns another user's saved list -- there is no way to ask for it", async () => {
    // The saved-posts endpoint takes no userId parameter at all; it is always "mine".
    const res = await req("/saved-posts", { userId: "u_student_in" });
    expect(res.status).toBe(200);
    const body = await json<PageDto>(res);
    expect(body.items).toEqual([]); // proves it's scoped, not just "happens to be empty"
  });
});

describe("happy path", () => {
  it("returns the feed newest-first with hydrated flags", async () => {
    const res = await req("/courses/c_1/posts", { userId: "u_student_in" });
    expect(res.status).toBe(200);
    const body = await json<PageDto>(res);
    expect(body.items.map((p) => p.id)).toEqual(["post_2", "post_1"]);
    expect(body.items[0]).toMatchObject({ hasSaved: false, savesCount: 0 });
  });

  it("saves a post, reflects hasSaved/savesCount, and is idempotent", async () => {
    const first = await req("/posts/post_1/save", { method: "POST", userId: "u_student_in" });
    expect(first.status).toBe(200);
    expect(await json(first)).toEqual({ hasSaved: true, savesCount: 1 });

    const second = await req("/posts/post_1/save", { method: "POST", userId: "u_student_in" });
    expect(await json(second)).toEqual({ hasSaved: true, savesCount: 1 }); // no double-count

    const feed = await req("/courses/c_1/posts", { userId: "u_student_in" });
    const feedBody = await json<PageDto>(feed);
    const post1 = feedBody.items.find((p) => p.id === "post_1");
    expect(post1).toMatchObject({ hasSaved: true, savesCount: 1 });
  });

  it("un-saves, then re-save reactivates rather than duplicating", async () => {
    await req("/posts/post_1/save", { method: "POST", userId: "u_student_in" });
    const unsave = await req("/posts/post_1/save", { method: "DELETE", userId: "u_student_in" });
    expect(await json(unsave)).toEqual({ hasSaved: false, savesCount: 0 });

    const savedListAfterUnsave = await req("/saved-posts", { userId: "u_student_in" });
    expect((await json<PageDto>(savedListAfterUnsave)).items).toEqual([]);

    const resave = await req("/posts/post_1/save", { method: "POST", userId: "u_student_in" });
    expect(await json(resave)).toEqual({ hasSaved: true, savesCount: 1 });

    const savedListAfterResave = await req("/saved-posts", { userId: "u_student_in" });
    const items = (await json<PageDto>(savedListAfterResave)).items;
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("post_1");
  });

  it("orders the saved list most-recently-saved first", async () => {
    await req("/posts/post_1/save", { method: "POST", userId: "u_student_in" });
    await new Promise((r) => setTimeout(r, 5));
    await req("/posts/post_2/save", { method: "POST", userId: "u_student_in" });

    const res = await req("/saved-posts", { userId: "u_student_in" });
    const items = (await json<PageDto>(res)).items;
    expect(items.map((p) => p.id)).toEqual(["post_2", "post_1"]);
  });

  it("lets a moderator remove a post, and students then get a 404 for it", async () => {
    const del = await req("/posts/post_1", { method: "DELETE", userId: "u_mod" });
    expect(del.status).toBe(200);

    const res = await req("/posts/post_1", { userId: "u_student_in" });
    expect(res.status).toBe(404);
  });

  it("403s a student trying to remove a post", async () => {
    const res = await req("/posts/post_1", { method: "DELETE", userId: "u_student_in" });
    expect(res.status).toBe(403);
  });
});
