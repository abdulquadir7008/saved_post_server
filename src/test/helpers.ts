import { createDb, type Db } from "../db/client.js";
import { migrate } from "drizzle-orm/libsql/migrator";
import { courses, enrollments, posts, users } from "../db/schema.js";

export async function createTestDb(): Promise<Db> {
  const db = createDb(":memory:");
  await migrate(db, { migrationsFolder: "./drizzle" });

  await db.insert(users).values([
    { id: "u_student_in", name: "Student In-Course", role: "student" },
    { id: "u_student_out", name: "Student Out-Of-Course", role: "student" },
    { id: "u_mod", name: "Moderator", role: "moderator" },
  ]);

  await db.insert(courses).values([{ id: "c_1", name: "Course One" }]);

  await db.insert(enrollments).values([{ id: "e_1", userId: "u_student_in", courseId: "c_1" }]);

  await db.insert(posts).values([
    {
      id: "post_1",
      courseId: "c_1",
      authorId: "u_student_in",
      title: "First post",
      body: "Body of the first post",
      createdAt: new Date(Date.now() - 60_000),
    },
    {
      id: "post_2",
      courseId: "c_1",
      authorId: "u_student_in",
      title: "Second post",
      body: "Body of the second post",
      createdAt: new Date(),
    },
  ]);

  return db;
}
