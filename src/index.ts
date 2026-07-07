import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createDb } from "./db/client.js";

const db = createDb();
const app = createApp(db);
const port = Number(process.env.PORT ?? 4000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Saved Posts API listening on http://localhost:${info.port}`);
});
