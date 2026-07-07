import { createDb } from "./client.js";
import { courses, enrollments, posts, saves, users } from "./schema.js";
import { randomUUID } from "node:crypto";

const db = createDb();

async function main() {
  console.log("Seeding...");

  // Wipe existing data (idempotent re-seed for local dev).
  await db.delete(saves);
  await db.delete(posts);
  await db.delete(enrollments);
  await db.delete(courses);
  await db.delete(users);

  const [alice, bob, cara, dev, mona] = await db
    .insert(users)
    .values([
      { id: "u_alice", name: "Alice Chen", role: "student" },
      { id: "u_bob", name: "Bob Okafor", role: "student" },
      { id: "u_cara", name: "Cara Lindqvist", role: "student" },
      { id: "u_dev", name: "Dev Patel", role: "student" },
      { id: "u_mona", name: "Mona Reyes", role: "moderator" },
    ])
    .returning();

  const [cs101, hist201] = await db
    .insert(courses)
    .values([
      { id: "c_cs101", name: "CS 101: Intro to Programming" },
      { id: "c_hist201", name: "HIST 201: The Modern World" },
    ])
    .returning();

  await db.insert(enrollments).values([
    { id: randomUUID(), userId: alice!.id, courseId: cs101!.id },
    { id: randomUUID(), userId: bob!.id, courseId: cs101!.id },
    { id: randomUUID(), userId: cara!.id, courseId: hist201!.id },
    { id: randomUUID(), userId: bob!.id, courseId: hist201!.id },
    // Dev is enrolled in nothing -- useful for exercising the 403 path.
  ]);

  const now = Date.now();
  const minute = 60_000;

  await db.insert(posts).values([
    {
      id: "p_1",
      courseId: cs101!.id,
      authorId: alice!.id,
      title: "Welcome thread — introduce yourself!",
      body: "Hi everyone, excited to be taking this course. What are you hoping to build by the end of the term?",
      createdAt: new Date(now - 500 * minute),
    },
    {
      id: "p_2",
      courseId: cs101!.id,
      authorId: bob!.id,
      title: "Recursion is finally clicking",
      body: "The base-case / recursive-case framing from lecture 4 made it click for me. Anyone have a good visualizer?",
      createdAt: new Date(now - 300 * minute),
    },
    {
      id: "p_3",
      courseId: cs101!.id,
      authorId: alice!.id,
      title: "Assignment 2 clarification",
      body: "Does the sorting assignment need to be stable, or is any correct order fine?",
      createdAt: new Date(now - 120 * minute),
    },
    {
      id: "p_4",
      courseId: cs101!.id,
      authorId: bob!.id,
      title: "Study group Thursday?",
      body: "Thinking of meeting in the library at 6pm before the midterm. Anyone in?",
      createdAt: new Date(now - 30 * minute),
    },
    {
      id: "p_5",
      courseId: hist201!.id,
      authorId: cara!.id,
      title: "Primary sources for the essay",
      body: "The archive linked in week 3 has some great scanned letters if anyone is still looking for sources.",
      createdAt: new Date(now - 400 * minute),
    },
    {
      id: "p_6",
      courseId: hist201!.id,
      authorId: bob!.id,
      title: "Question about the reading",
      body: "In chapter 6, is the author being ironic about the 'inevitability' framing, or arguing it sincerely?",
      createdAt: new Date(now - 60 * minute),
    },
  ]);

  console.log("Seeded users:", [alice, bob, cara, dev, mona].map((u) => u?.id));
  console.log("Seeded courses:", [cs101, hist201].map((c) => c?.id));
  console.log("Done.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => process.exit(0));
