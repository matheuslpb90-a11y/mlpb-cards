import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { readPrefs } from "@/lib/notify-prefs";
import { PushToggle } from "@/components/PushToggle";
import { PrefsForm } from "./PrefsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minhas notificações — MLPB Cards" };

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/minha-conta/notificacoes");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/minha-conta" className="text-sm text-slate-400">← Minha conta</Link>
      <h1 className="text-2xl font-bold">🔔 Minhas notificações</h1>
      <p className="text-sm text-slate-500">Escolha o que você quer receber e por onde. <b>Celular</b> = notificação na tela (mesmo bloqueada), depois de ativar abaixo neste aparelho.</p>
      <PushToggle loggedIn next="/minha-conta/notificacoes" />
      <PrefsForm initial={readPrefs(user.notifyJson)} waOptIn={user.waOptIn} />
    </div>
  );
}
