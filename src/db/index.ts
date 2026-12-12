import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { SavedFearlessPlaybook } from "@/types/esports";

// Resilient hybrid storage: uses Neon Serverless PostgreSQL via Drizzle ORM when DATABASE_URL is configured,
// and gracefully falls back to an in-memory map for zero-config local evaluation & CI tests.
const globalForPlaybooks = globalThis as unknown as {
  inMemoryPlaybooks?: Map<string, SavedFearlessPlaybook>;
};

const memoryStore =
  globalForPlaybooks.inMemoryPlaybooks ??
  new Map<string, SavedFearlessPlaybook>();
globalForPlaybooks.inMemoryPlaybooks = memoryStore;

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes("ep-example") || url.includes("ep-demo")) {
    return null;
  }
  const sql = neon(url);
  return drizzle(sql, { schema });
}

export async function savePlaybookRecord(
  playbook: SavedFearlessPlaybook
): Promise<{ storage: "neon-postgres" | "memory-fallback"; slug: string }> {
  memoryStore.set(playbook.slug, playbook);

  const db = getDb();
  if (!db) {
    return { storage: "memory-fallback", slug: playbook.slug };
  }

  try {
    await db
      .insert(schema.fearlessPlaybooks)
      .values({
        slug: playbook.slug,
        title: playbook.title,
        opponentTeamId: playbook.opponentTeamId,
        c9Side: playbook.c9Side,
        currentGameNumber: playbook.currentGameNumber,
        fearlessLockedChampions: playbook.fearlessLockedChampions,
        completedGames: playbook.completedGames,
        activeDraftActions: playbook.activeDraftActions,
        coachNotes: playbook.coachNotes,
      })
      .onConflictDoUpdate({
        target: schema.fearlessPlaybooks.slug,
        set: {
          title: playbook.title,
          currentGameNumber: playbook.currentGameNumber,
          fearlessLockedChampions: playbook.fearlessLockedChampions,
          completedGames: playbook.completedGames,
          activeDraftActions: playbook.activeDraftActions,
          coachNotes: playbook.coachNotes,
        },
      });
    return { storage: "neon-postgres", slug: playbook.slug };
  } catch {
    return { storage: "memory-fallback", slug: playbook.slug };
  }
}

export async function getPlaybookBySlug(
  slug: string
): Promise<SavedFearlessPlaybook | null> {
  const db = getDb();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(schema.fearlessPlaybooks)
        .where(eq(schema.fearlessPlaybooks.slug, slug))
        .limit(1);
      if (rows.length > 0) {
        const r = rows[0];
        return {
          slug: r.slug,
          title: r.title,
          opponentTeamId: r.opponentTeamId,
          c9Side: r.c9Side,
          currentGameNumber: r.currentGameNumber,
          fearlessLockedChampions: r.fearlessLockedChampions,
          completedGames: r.completedGames,
          activeDraftActions: r.activeDraftActions,
          coachNotes: r.coachNotes,
          createdAt: r.createdAt.toISOString(),
        };
      }
    } catch {
      // Fallback to in-memory cache
    }
  }
  return memoryStore.get(slug) ?? null;
}
