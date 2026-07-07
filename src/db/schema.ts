import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const roleEnum = ["student", "moderator"] as const;
export type Role = (typeof roleEnum)[number];

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role", { enum: roleEnum }).notNull().default("student"),
});

export const courses = sqliteTable("courses", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

// Which students belong to which course. A student can only read/save posts
// in a course they're enrolled in. Moderators bypass this check entirely.
export const enrollments = sqliteTable(
  "enrollments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id),
  },
  (t) => ({
    userCourseUnique: uniqueIndex("enrollments_user_course_unique").on(t.userId, t.courseId),
    byUser: index("enrollments_by_user").on(t.userId),
  })
);

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsecond') * 1000)`),
  },
  (t) => ({
    byCourseCreatedAt: index("posts_by_course_created_at").on(t.courseId, t.createdAt),
  })
);

// One row per (user, post) pair, ever. Un-saving flips `active` to false
// instead of deleting the row, so history/audit trail survives and a
// re-save can reactivate the same row instead of inserting a duplicate.
// The unique index on (user_id, post_id) is what makes "no duplicate
// active saves" a DB-level guarantee rather than just an app-level one.
export const saves = sqliteTable(
  "saves",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsecond') * 1000)`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsecond') * 1000)`),
  },
  (t) => ({
    userPostUnique: uniqueIndex("saves_user_post_unique").on(t.userId, t.postId),
    byPostActive: index("saves_by_post_active").on(t.postId, t.active),
    byUserActive: index("saves_by_user_active").on(t.userId, t.active),
  })
);

export type User = typeof users.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Save = typeof saves.$inferSelect;
