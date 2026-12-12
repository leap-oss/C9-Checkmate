import { notFound } from "next/navigation";
import { getPlaybookBySlug } from "@/db";
import { WarRoomDashboard } from "@/components/draft/WarRoomDashboard";
import { decodePlaybookToken } from "@/lib/playbook-codec";
import { sanitizePlaybook } from "@/lib/playbook-validation";

export const dynamic = "force-dynamic";

export default async function SharedPlaybookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pb?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  let playbook = sanitizePlaybook(await getPlaybookBySlug(slug));
  if (!playbook && sp.pb) {
    playbook = decodePlaybookToken(sp.pb);
  }

  if (!playbook) {
    notFound();
  }

  return <WarRoomDashboard initialPlaybook={playbook} />;
}
