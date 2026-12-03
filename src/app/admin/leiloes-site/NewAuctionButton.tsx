"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { quickCreateAction } from "./actions";

export function NewAuctionButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button className="btn-primary ml-auto" disabled={pending} onClick={() => start(async () => { const r = await quickCreateAction(); router.push(`/admin/leiloes-site/${r.id}`); })}>
      {pending ? "Criando…" : "＋ Criar leilão"}
    </button>
  );
}
