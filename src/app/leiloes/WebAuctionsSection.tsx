/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { db } from "@/lib/db";
import { canSeeAuctions } from "@/lib/web-auction/view";
import { auctionsEnabled } from "@/lib/web-auction/flag";

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Leilões do site (votação no site): abas Ao vivo, Em breve e Encerrados. */
export async function WebAuctionsSection({ tab }: { tab?: string }) {
  if (!(await canSeeAuctions())) return null;
  const t = tab === "breve" || tab === "encerrados" ? tab : "vivo";
  const where = t === "vivo" ? { status: "OPEN" } : t === "breve" ? { status: "SCHEDULED" } : { status: "ENDED" };
  const [list, counts] = await Promise.all([
    db.webAuction.findMany({
      where, orderBy: t === "encerrados" ? { endsAt: "desc" } : { opensAt: "asc" }, take: t === "encerrados" ? 9 : 30,
      include: { items: { select: { imagesJson: true }, take: 4, orderBy: { position: "asc" } }, _count: { select: { items: true } } },
    }),
    db.webAuction.groupBy({ by: ["status"], where: { status: { in: ["OPEN", "SCHEDULED", "ENDED"] } }, _count: true }),
  ]);
  const n = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  if (!n("OPEN") && !n("SCHEDULED") && !n("ENDED")) return null;
  const tabLink = (k: string, label: string, c: number) => (
    <Link href={`/leiloes?aba=${k}`} scroll={false} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${t === k ? "border-brand bg-brand text-black" : "border-slate-600"}`}>{label} ({c})</Link>
  );
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-bold">🗳️ Leilões no site</h2>
        <p className="text-sm text-slate-500">Escolha um dos 5 valores de cada carta — o maior voto leva. “Comprar agora” leva na hora.{!auctionsEnabled() && " (modo teste: só admins veem)"}</p>
      </div>
      <div className="flex flex-wrap gap-2">{tabLink("vivo", "🔴 Ao vivo", n("OPEN"))}{tabLink("breve", "Em breve", n("SCHEDULED"))}{tabLink("encerrados", "Encerrados", n("ENDED"))}</div>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((a) => {
          const imgs = a.items.map((i) => { try { return (JSON.parse(i.imagesJson) as string[])[0]; } catch { return ""; } }).filter(Boolean);
          return (
            <Link key={a.id} href={`/leilao/${a.code}`} className="card flex gap-4 p-4 hover:border-brand">
              <div className="flex w-28 shrink-0 -space-x-10">
                {a.coverUrl ? <img src={a.coverUrl} alt="" className="w-28 rounded-lg object-cover" /> : imgs.slice(0, 3).map((u, i) => <img key={i} src={u} alt="" className="w-16 rounded shadow-lg" style={{ transform: `rotate(${(i - 1) * 6}deg)` }} />)}
              </div>
              <div className="min-w-0 space-y-1">
                <span className={`inline-block rounded px-2 py-0.5 text-xs font-bold ${a.status === "OPEN" ? "bg-red-600 text-white" : "bg-white/10"}`}>{a.status === "OPEN" ? "● AO VIVO" : a.status === "SCHEDULED" ? "EM BREVE" : "ENCERRADO"}</span>
                <h3 className="font-bold leading-tight">{a.title}</h3>
                <p className="text-xs text-slate-500">{a._count.items} carta(s) · {a.status === "SCHEDULED" ? `abre ${fmt(a.opensAt)}` : a.status === "OPEN" ? `encerra ${fmt(a.endsAt)}` : `encerrou ${fmt(a.endsAt)}`}</p>
              </div>
            </Link>
          );
        })}
        {!list.length && <p className="card p-6 text-center text-sm text-slate-500">Nenhum leilão nesta aba.</p>}
      </div>
    </section>
  );
}
