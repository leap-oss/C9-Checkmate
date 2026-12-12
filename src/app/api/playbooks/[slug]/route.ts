import { NextRequest, NextResponse } from "next/server";
import { getPlaybookBySlug } from "@/db";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const playbook = await getPlaybookBySlug(slug);
  if (!playbook) {
    return NextResponse.json(
      { ok: false, error: "Playbook not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true, playbook });
}
