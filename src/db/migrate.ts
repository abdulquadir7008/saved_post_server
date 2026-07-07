import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb } from "./client.js";

const db = createDb();
await migrate(db, { migrationsFolder: "./drizzle" });
console.log("Migrations applied.");
