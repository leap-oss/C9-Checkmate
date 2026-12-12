import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { savePlaybookRecord } from "@/db";
import { encodePlaybookToken } from "@/lib/playbook-codec";
import { sanitizePlaybook } from "@/lib/playbook-validation";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Request body must be JSON." }, { status: 400 });
  }

  const record = sanitizePlaybook({
    ...(body && typeof body === "object" ? body : {}),
    slug: nanoid(7).toLowerCase(),
    createdAt: new Date().toISOString(),
  });
  if (!record) {
    return NextResponse.json(
      { ok: false, error: "Playbook data is incomplete or invalid." },
      { status: 400 }
    );
  }

  try {
    const result = await savePlaybookRecord(record);
    const sharePath =
      result.storage === "neon-postgres"
        ? `/playbook/${result.slug}`
        : `/playbook/${result.slug}?pb=${encodePlaybookToken(record)}`;
    return NextResponse.json({ ok: true, slug: result.slug, storage: result.storage, sharePath });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not save the playbook." }, { status: 500 });
  }
}
