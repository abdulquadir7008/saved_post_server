/**
 * Opaque cursor pagination. The cursor encodes the sort key of the last
 * item on the previous page (a timestamp + id tiebreaker) so pages stay
 * stable even as new rows are inserted between requests.
 */

export type Cursor = { ts: number; id: string };

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeCursor(raw: string | undefined | null): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof parsed.ts === "number" &&
      typeof parsed.id === "string"
    ) {
      return { ts: parsed.ts, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 50;

export function clampPageSize(raw: number | undefined): number {
  if (!raw || Number.isNaN(raw) || raw <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(raw, MAX_PAGE_SIZE);
}

/** Builds the next cursor from a page of results, or null if it was the last page. */
export function buildNextCursor<T>(
  pageItemsPlusOne: T[],
  limit: number,
  getKey: (item: T) => Cursor
): { items: T[]; nextCursor: string | null } {
  const hasMore = pageItemsPlusOne.length > limit;
  const items = hasMore ? pageItemsPlusOne.slice(0, limit) : pageItemsPlusOne;
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(getKey(last)) : null;
  return { items, nextCursor };
}
