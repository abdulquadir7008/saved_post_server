/**
 * Pure decision logic for the save / un-save state machine.
 *
 * There is exactly one row per (userId, postId) pair, ever. It is never
 * deleted. `active` tracks whether the save is "live" right now. This
 * module decides what to *do* to that row (or its absence) given the
 * intent ("save" or "unsave") — it touches no database and can be
 * exhaustively unit tested.
 */

export type ExistingSaveRow = {
  active: boolean;
} | null;

export type SaveAction =
  /** No row exists yet: insert a new active row. */
  | { type: "insert" }
  /** A row exists but is inactive: flip it back to active (re-save). */
  | { type: "reactivate" }
  /** A row exists and is already active: nothing to do. */
  | { type: "noop_already_active" }
  /** A row exists and is active: flip it to inactive (soft delete). */
  | { type: "deactivate" }
  /** No row, or an already-inactive row: nothing to do. */
  | { type: "noop_already_inactive" };

/** Decide what to do when the user wants to SAVE a post. */
export function decideSave(existing: ExistingSaveRow): SaveAction {
  if (existing === null) return { type: "insert" };
  if (existing.active) return { type: "noop_already_active" };
  return { type: "reactivate" };
}

/** Decide what to do when the user wants to UN-SAVE a post. */
export function decideUnsave(existing: ExistingSaveRow): SaveAction {
  if (existing === null) return { type: "noop_already_inactive" };
  if (!existing.active) return { type: "noop_already_inactive" };
  return { type: "deactivate" };
}

/** Whether an action actually needs to touch the database. */
export function isMutatingAction(action: SaveAction): boolean {
  return action.type === "insert" || action.type === "reactivate" || action.type === "deactivate";
}

/** The `active` value the row should have *after* the action is applied. */
export function resultingActiveState(action: SaveAction): boolean {
  switch (action.type) {
    case "insert":
    case "reactivate":
    case "noop_already_active":
      return true;
    case "deactivate":
    case "noop_already_inactive":
      return false;
  }
}
