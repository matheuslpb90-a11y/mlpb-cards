import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { jpDbGuard, jpProfileMissing } from "@/lib/jp/db";
import { clientProfile } from "@/lib/jp/client-data";
import { JpTabBar } from "@/components/jp/JpTabBar";
import { JpAlerts } from "@/components/jp/JpAlerts";

export const dynamic = "force-dynamic";

export default async function JpAreaLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/japao");
  if (!(await jpDbGuard()).views)
    return <div className="card mx-auto max-w-xl p-6 text-center"><p className="text-lg font-bold">🇯🇵 MLPB Japão</p><p className="mt-2 text-slate-600">O serviço está em manutenção. Volte em alguns minutos.</p></div>;
  const profile = await clientProfile(user.id);
  if (jpProfileMissing(user, !!profile).length > 0) redirect("/japao/cadastro");
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-24 md:pb-0">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-brand">🇯🇵 MLPB Japão</p>
          <h1 className="text-xl font-bold">Encomendas do Japão</h1>
        </div>
        <p className="text-right text-xs text-slate-500">Olá, {user.name.split(" ")[0]}</p>
      </div>
      <JpAlerts userId={user.id} />
      <JpTabBar />
      {children}
    </div>
  );
}
