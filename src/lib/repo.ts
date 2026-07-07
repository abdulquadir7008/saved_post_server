import { and, desc, eq, inArray, lt, or, sql, count } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { courses, enrollments, posts, saves, users } from "../db/schema.js";
import type { Post, User } from "../db/schema.js";
import { decideSave, decideUnsave, isMutatingAction, resultingActiveState } from "./save-logic.js";
import { buildNextCursor, clampPageSize, decodeCursor, type Cursor } from "./pagination.js";
import { randomUUID } from "node:crypto";

export type HydratedPost = Post & { hasSaved: boolean; savesCount: number; authorName: string };

export async function getUserById(db: Db, userId: string): Promise<User | undefined> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0];
}

export async function getCourseById(db: Db, courseId: string) {
  const rows = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  return rows[0];
}

export async function isEnrolled(db: Db, userId: string, courseId: string): Promise<boolean> {
  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
    .limit(1);
  return rows.length > 0;
}

export async function getPostById(db: Db, postId: string): Promise<Post | undefined> {
  const rows = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  return rows[0];
}

/** Attaches hasSaved/savesCount to a batch of posts in exactly 2 extra queries (no N+1). */
async function hydrate(db: Db, rows: Post[], viewerId: string): Promise<HydratedPost[]> {
  if (rows.length === 0) return [];
  const postIds = rows.map((p) => p.id);
  const authorIds = [...new Set(rows.map((p) => p.authorId))];

  const [countRows, viewerSaveRows, authorRows] = await Promise.all([
    db
      .select({ postId: saves.postId, n: count() })
      .from(saves)
      .where(and(inArray(saves.postId, postIds), eq(saves.active, true)))
      .groupBy(saves.postId),
    db
      .select({ postId: saves.postId })
      .from(saves)
      .where(and(inArray(saves.postId, postIds), eq(saves.userId, viewerId), eq(saves.active, true))),
    db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, authorIds)),
  ]);

  const countMap = new Map(countRows.map((r) => [r.postId, r.n]));
  const savedSet = new Set(viewerSaveRows.map((r) => r.postId));
  const nameMap = new Map(authorRows.map((r) => [r.id, r.name]));

  return rows.map((p) => ({
    ...p,
    hasSaved: savedSet.has(p.id),
    savesCount: countMap.get(p.id) ?? 0,
    authorName: nameMap.get(p.authorId) ?? "Unknown",
  }));
}

export type Page<T> = { items: T[]; nextCursor: string | null };

export async function getFeed(
  db: Db,
  opts: { courseId: string; viewerId: string; limit?: number; cursor?: string }
): Promise<Page<HydratedPost>> {
  const limit = clampPageSize(opts.limit);
  const cursor = decodeCursor(opts.cursor);

  const cursorCondition = cursor
    ? or(
        lt(posts.createdAt, new Date(cursor.ts)),
        and(eq(posts.createdAt, new Date(cursor.ts)), lt(posts.id, cursor.id))
      )
    : undefined;

  const rows = await db
    .select()
    .from(posts)
    .where(cursorCondition ? and(eq(posts.courseId, opts.courseId), cursorCondition) : eq(posts.courseId, opts.courseId))
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(limit + 1);

  const { items, nextCursor } = buildNextCursor(rows, limit, (p): Cursor => ({ ts: p.createdAt.getTime(), id: p.id }));
  return { items: await hydrate(db, items, opts.viewerId), nextCursor };
}

export async function getSavedList(
  db: Db,
  opts: { viewerId: string; limit?: number; cursor?: string }
): Promise<Page<HydratedPost & { savedAt: Date }>> {
  const limit = clampPageSize(opts.limit);
  const cursor = decodeCursor(opts.cursor);

  const cursorCondition = cursor
    ? or(
        lt(saves.updatedAt, new Date(cursor.ts)),
        and(eq(saves.updatedAt, new Date(cursor.ts)), lt(saves.id, cursor.id))
      )
    : undefined;

  const baseCondition = and(eq(saves.userId, opts.viewerId), eq(saves.active, true));

  const rows = await db
    .select({ post: posts, savedAt: saves.updatedAt, saveId: saves.id })
    .from(saves)
    .innerJoin(posts, eq(posts.id, saves.postId))
    .where(cursorCondition ? and(baseCondition, cursorCondition) : baseCondition)
    .orderBy(desc(saves.updatedAt), desc(saves.id))
    .limit(limit + 1);

  const { items, nextCursor } = buildNextCursor(
    rows,
    limit,
    (r): Cursor => ({ ts: r.savedAt.getTime(), id: r.saveId })
  );

  const hydrated = await hydrate(
    db,
    items.map((r) => r.post),
    opts.viewerId
  );
  const savedAtById = new Map(items.map((r) => [r.post.id, r.savedAt]));
  return {
    items: hydrated.map((p) => ({ ...p, savedAt: savedAtById.get(p.id)! })),
    nextCursor,
  };
}

/** Applies the save/un-save state machine from save-logic.ts against the DB. */
async function applySaveIntent(
  db: Db,
  userId: string,
  postId: string,
  intent: "save" | "unsave"
): Promise<{ hasSaved: boolean; savesCount: number }> {
  const existingRows = await db
    .select({ id: saves.id, active: saves.active })
    .from(saves)
    .where(and(eq(saves.userId, userId), eq(saves.postId, postId)))
    .limit(1);
  const existing = existingRows[0] ? { active: existingRows[0].active } : null;

  const action = intent === "save" ? decideSave(existing) : decideUnsave(existing);

  if (isMutatingAction(action)) {
    const nextActive = resultingActiveState(action);
    if (action.type === "insert") {
      await db.insert(saves).values({ id: randomUUID(), userId, postId, active: true });
    } else {
      await db
        .update(saves)
        .set({ active: nextActive, updatedAt: new Date() })
        .where(and(eq(saves.userId, userId), eq(saves.postId, postId)));
    }
  }

  const countRows = await db
    .select({ n: count() })
    .from(saves)
    .where(and(eq(saves.postId, postId), eq(saves.active, true)));

  return { hasSaved: resultingActiveState(action), savesCount: countRows[0]?.n ?? 0 };
}

export async function savePost(db: Db, userId: string, postId: string) {
  return applySaveIntent(db, userId, postId, "save");
}

export async function unsavePost(db: Db, userId: string, postId: string) {
  return applySaveIntent(db, userId, postId, "unsave");
}

export async function removePost(db: Db, postId: string): Promise<void> {
  await db.delete(posts).where(eq(posts.id, postId));
}
