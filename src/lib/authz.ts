import type { Role } from "../db/schema.js";

export class HttpError extends Error {
  constructor(
    public status: 401 | 403 | 404,
    message: string
  ) {
    super(message);
  }
}

export type AuthContext = {
  userId: string;
  role: Role;
};

/**
 * A moderator can read/act on any post regardless of course enrollment.
 * A student must be enrolled in the post's course.
 */
export function canAccessCourse(ctx: AuthContext, isEnrolled: boolean): boolean {
  if (ctx.role === "moderator") return true;
  return isEnrolled;
}

export function assertCanAccessCourse(ctx: AuthContext, isEnrolled: boolean): void {
  if (!canAccessCourse(ctx, isEnrolled)) {
    throw new HttpError(403, "You are not enrolled in this course.");
  }
}

export function canRemovePost(ctx: AuthContext): boolean {
  return ctx.role === "moderator";
}
