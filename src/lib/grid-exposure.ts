/**
 * Separation of public vs. local GRID data access (P0-1):
 * - Aggregated statistics and draft records are permitted in public demos.
 * - Per-game spatial position, kill, and objective event-stream replays remain
 *   locked in production unless `GRID_PUBLIC_DATA_DEMO_APPROVED=true`.
 */
export function isAggregateGridAllowed(): boolean {
  return true;
}

export function isPublicGridReplayApproved(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.GRID_PUBLIC_DATA_DEMO_APPROVED === "true"
  );
}

/** Backwards-compatible alias for raw event-feed replay routes. */
export const isPublicGridDemoApproved = isPublicGridReplayApproved;
