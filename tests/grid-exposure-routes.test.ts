import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as syncPost } from "@/app/api/grid/sync/route";
import { GET as replayGet } from "@/app/api/grid/replay/route";
import { GET as draftsGet } from "@/app/api/grid/drafts/route";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("P0-1 production vs local GRID API exposure", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows /api/grid/sync in production without STL_DATA_DIR and returns 200 aggregated statistics", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STL_DATA_DIR", "/nonexistent-stl-folder");
    vi.stubEnv("GRID_PUBLIC_DATA_DEMO_APPROVED", "");
    vi.stubEnv("GRID_API_KEY", "");

    const req = new NextRequest("http://localhost:3000/api/grid/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId: "47363", seriesId: "3000374" }),
    });

    const res = await syncPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.mode).toBe("verified-grid-snapshot");
    expect(json.normalized?.sourceMode).toBe("verified-grid-snapshot");
    expect(json.normalized?.gamesAnalyzed).toBeGreaterThan(0);
    expect(json.note).toContain(
      "Cloud demo uses aggregated GRID statistics. Real replay runs locally."
    );
  });

  it("locks /api/grid/replay with 403 in production unless GRID_PUBLIC_DATA_DEMO_APPROVED=true", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GRID_PUBLIC_DATA_DEMO_APPROVED", "");

    const req = new NextRequest(
      "http://localhost:3000/api/grid/replay?seriesId=3000374&gameNumber=1"
    );
    const res = await replayGet(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.available).toBe(false);
    expect(json.error).toContain("Real replay runs locally");
  });

  it("P0-2: returns 200 honest empty state from /api/grid/drafts when no local data exists, and serves static draft JSON when extracted", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STL_DATA_DIR", "none");
    vi.stubEnv("LOCAL_GRID_DRAFTS_DIR", "none");

    const emptyReq = new NextRequest(
      "http://localhost:3000/api/grid/drafts?seriesId=3000374&gameNumber=1"
    );
    const emptyRes = await draftsGet(emptyReq);
    expect(emptyRes.status).toBe(200);
    const emptyJson = await emptyRes.json();
    expect(emptyJson.available).toBe(false);
    expect(emptyJson.message).toBe(
      "Recorded drafts are available when the GRID data folder is present."
    );

    // Now test reading an extracted static draft JSON from a gitignored folder
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "c9-drafts-test-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "3000374.json"),
        JSON.stringify({
          seriesId: "3000374",
          event: "LCS - Split 3 2026",
          games: [
            {
              gameNumber: 1,
              blueTeam: { id: "47363", name: "Team Liquid Alienware", won: true },
              redTeam: { id: "47351", name: "Cloud9 Kia", won: false },
              draftActions: [
                { sequenceNumber: 1, type: "ban", teamId: "47363", championName: "Azir" },
                { sequenceNumber: 7, type: "pick", teamId: "47351", championName: "K'Sante" },
              ],
            },
          ],
        }),
        "utf8"
      );
      vi.stubEnv("LOCAL_GRID_DRAFTS_DIR", tmpDir);
      const okReq = new NextRequest(
        "http://localhost:3000/api/grid/drafts?seriesId=3000374&gameNumber=1"
      );
      const okRes = await draftsGet(okReq);
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.available).toBe(true);
      expect(okJson.source).toBe("extracted-draft-json");
      expect(okJson.draft.draftActions).toHaveLength(2);
      expect(okJson.draft.draftActions[1].championId).toBe("KSante");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
