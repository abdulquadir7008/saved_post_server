import { describe, expect, it } from "vitest";
import { decideSave, decideUnsave, isMutatingAction, resultingActiveState } from "../lib/save-logic.js";

describe("decideSave", () => {
  it("inserts when no row exists yet", () => {
    const action = decideSave(null);
    expect(action).toEqual({ type: "insert" });
    expect(isMutatingAction(action)).toBe(true);
    expect(resultingActiveState(action)).toBe(true);
  });

  it("is a no-op when already active (idempotent double-save)", () => {
    const action = decideSave({ active: true });
    expect(action).toEqual({ type: "noop_already_active" });
    expect(isMutatingAction(action)).toBe(false);
    expect(resultingActiveState(action)).toBe(true);
  });

  it("reactivates an inactive (previously un-saved) row instead of inserting a duplicate", () => {
    const action = decideSave({ active: false });
    expect(action).toEqual({ type: "reactivate" });
    expect(isMutatingAction(action)).toBe(true);
    expect(resultingActiveState(action)).toBe(true);
  });
});

describe("decideUnsave", () => {
  it("is a no-op when no row exists (never saved)", () => {
    const action = decideUnsave(null);
    expect(action).toEqual({ type: "noop_already_inactive" });
    expect(isMutatingAction(action)).toBe(false);
    expect(resultingActiveState(action)).toBe(false);
  });

  it("is a no-op when already inactive (idempotent double-unsave)", () => {
    const action = decideUnsave({ active: false });
    expect(action).toEqual({ type: "noop_already_inactive" });
    expect(isMutatingAction(action)).toBe(false);
    expect(resultingActiveState(action)).toBe(false);
  });

  it("deactivates (soft deletes) an active row", () => {
    const action = decideUnsave({ active: true });
    expect(action).toEqual({ type: "deactivate" });
    expect(isMutatingAction(action)).toBe(true);
    expect(resultingActiveState(action)).toBe(false);
  });
});

describe("save -> unsave -> save round trip", () => {
  it("never needs to insert more than once (row is reused, count never double-books)", () => {
    // Simulate the row's lifecycle across a sequence of intents, purely in memory.
    let row: { active: boolean } | null = null;
    const applied: string[] = [];

    function apply(intent: "save" | "unsave") {
      const action = intent === "save" ? decideSave(row) : decideUnsave(row);
      applied.push(action.type);
      if (isMutatingAction(action)) {
        row = { active: resultingActiveState(action) };
      }
      return action;
    }

    apply("save"); // insert
    apply("save"); // noop_already_active
    apply("unsave"); // deactivate
    apply("unsave"); // noop_already_inactive
    apply("save"); // reactivate -- NOT insert, proving the row is reused

    expect(applied).toEqual([
      "insert",
      "noop_already_active",
      "deactivate",
      "noop_already_inactive",
      "reactivate",
    ]);
    expect(applied.filter((t) => t === "insert")).toHaveLength(1);
    expect(row).toEqual({ active: true });
  });
});
