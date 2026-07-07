import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema.js";
import fs from "node:fs";
import path from "node:path";

export type Db = ReturnType<typeof drizzle<typeof schema>>;

/** Creates a fresh Drizzle+libSQL(SQLite) client. Pass ":memory:" for tests. */
export function createDb(url: string = process.env.DATABASE_URL ?? "./data/dev.db"): Db {
  if (url !== ":memory:") {
    const dir = path.dirname(url);
    if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  }
  const client = createClient({ url: url === ":memory:" ? ":memory:" : `file:${url}` });
  return drizzle(client, { schema });
}
