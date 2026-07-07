import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { Db } from "./db/client.js";
import { requireAuth } from "./middleware/auth.js";
import { assertCanAccessCourse, canRemovePost, HttpError } from "./lib/authz.js";
import {
  getCourseById,
  getFeed,
  getPostById,
  getSavedList,
  isEnrolled,
  removePost,
  savePost,
  unsavePost,
} from "./lib/repo.js";
import { courses, enrollments } from "./db/schema.js";
import { eq } from "drizzle-orm";

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(50).optional(),
  cursor: z.string().optional(),
});

export function createApp(db: Db) {
  const app = new Hono();

  app.use("*", cors());
  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.message }, err.status);
    }
    console.error(err);
    return c.json({ error: "Internal server error" }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  const auth = requireAuth(db);

  // List courses, flagged with whether the current user is enrolled.
  // Moderators see every course; students see their enrolled ones flagged.
  app.get("/courses", auth, async (c) => {
    const ctx = c.get("auth");
    const allCourses = await db.select().from(courses);
    const myEnrollments = await db
      .select({ courseId: enrollments.courseId })
      .from(enrollments)
      .where(eq(enrollments.userId, ctx.userId));
    const enrolledSet = new Set(myEnrollments.map((e) => e.courseId));
    return c.json({
      courses: allCourses.map((course) => ({
        ...course,
        isEnrolled: ctx.role === "moderator" || enrolledSet.has(course.id),
      })),
    });
  });

  app.get("/courses/:courseId/posts", auth, async (c) => {
    const ctx = c.get("auth");
    const courseId = c.req.param("courseId");
    const query = pageQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);

    const course = await getCourseById(db, courseId);
    if (!course) throw new HttpError(404, "Course not found.");

    const enrolled = await isEnrolled(db, ctx.userId, courseId);
    assertCanAccessCourse(ctx, enrolled);

    const page = await getFeed(db, {
      courseId,
      viewerId: ctx.userId,
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return c.json(page);
  });

  app.get("/saved-posts", auth, async (c) => {
    const ctx = c.get("auth");
    const query = pageQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);

    // "OWN" rule: this always reads the caller's own saves. There is no
    // userId query param, so there is no way to ask for someone else's list.
    const page = await getSavedList(db, {
      viewerId: ctx.userId,
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return c.json(page);
  });

  app.get("/posts/:postId", auth, async (c) => {
    const ctx = c.get("auth");
    const postId = c.req.param("postId");
    const post = await getPostById(db, postId);
    if (!post) throw new HttpError(404, "Post not found.");
    const enrolled = await isEnrolled(db, ctx.userId, post.courseId);
    assertCanAccessCourse(ctx, enrolled);
    return c.json({ post });
  });

  app.delete("/posts/:postId", auth, async (c) => {
    const ctx = c.get("auth");
    const postId = c.req.param("postId");
    const post = await getPostById(db, postId);
    if (!post) throw new HttpError(404, "Post not found.");
    if (!canRemovePost(ctx)) throw new HttpError(403, "Only moderators can remove posts.");
    await removePost(db, postId);
    return c.json({ removed: true });
  });

  app.post("/posts/:postId/save", auth, async (c) => {
    const ctx = c.get("auth");
    const postId = c.req.param("postId");
    const post = await getPostById(db, postId);
    if (!post) throw new HttpError(404, "Post not found.");
    const enrolled = await isEnrolled(db, ctx.userId, post.courseId);
    assertCanAccessCourse(ctx, enrolled);
    const result = await savePost(db, ctx.userId, postId);
    return c.json(result);
  });

  app.delete("/posts/:postId/save", auth, async (c) => {
    const ctx = c.get("auth");
    const postId = c.req.param("postId");
    const post = await getPostById(db, postId);
    if (!post) throw new HttpError(404, "Post not found.");
    const enrolled = await isEnrolled(db, ctx.userId, post.courseId);
    assertCanAccessCourse(ctx, enrolled);
    const result = await unsavePost(db, ctx.userId, postId);
    return c.json(result);
  });

  return app;
}
