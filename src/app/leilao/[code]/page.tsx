import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeAuctions, liveAuction } from "@/lib/web-auction/view";
import { LiveAuction } from "./LiveAuction";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  if (!(await canSeeAuctions())) return { title: "Leilão | MLPB Cards" };
  const d = await liveAuction(Number((await params).code) || -1).catch(() => null);
  return d ? { title: `${d.auction.title} — Leilão | MLPB Cards`, description: `${d.items.length} cartas em leilão. Vote no valor que quer pagar.` } : { title: "Leilão | MLPB Cards" };
}

export default async function LeilaoPage({ params }: { params: Promise<{ code: string }> }) {
  if (!(await canSeeAuctions())) notFound();
  const data = await liveAuction(Number((await params).code) || -1);
  if (!data) notFound();
  return (
    <Suspense>
      <LiveAuction initial={data} />
    </Suspense>
  );
}
