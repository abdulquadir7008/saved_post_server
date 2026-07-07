import type { MiddlewareHandler } from "hono";
import type { Db } from "../db/client.js";
import { getUserById } from "../lib/repo.js";
import type { AuthContext } from "../lib/authz.js";

declare module "hono" {
  interface ContextVariableMap {
    auth: AuthContext;
  }
}

/**
 * Auth is stubbed per the assignment brief: no real login. The client sends
 * an `x-user-id` header identifying who they claim to be.
 *
 * Deliberate choice: we look the ROLE up from the database ourselves rather
 * than trusting an `x-user-role` header from the client. In a stubbed-auth
 * world the header would normally come from a verified session/JWT anyway;
 * trusting a client-supplied role would make it trivial for any student to
 * grant themselves moderator access. This is noted in NOTES.md.
 */
export function requireAuth(db: Db): MiddlewareHandler {
  return async (c, next) => {
    const userId = c.req.header("x-user-id");
    if (!userId) {
      return c.json({ error: "Unauthenticated. Provide an x-user-id header." }, 401);
    }
    const user = await getUserById(db, userId);
    if (!user) {
      return c.json({ error: "Unauthenticated. Unknown user." }, 401);
    }
    c.set("auth", { userId: user.id, role: user.role });
    await next();
  };
}
