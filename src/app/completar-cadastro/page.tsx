import { redirect } from "next/navigation";
import { basicComplete, profileComplete, requireUser, safeNext } from "@/lib/auth";
import { ProfileForm } from "../minha-conta/ProfileForm";

export const dynamic = "force-dynamic";

export default async function CompleteProfilePage({ searchParams }: { searchParams: Promise<{ next?: string; completo?: string }> }) {
  const { next, completo } = await searchParams;
  const user = await requireUser("/completar-cadastro");
  const go = safeNext(next);
  // ?completo=1: pede tudo (para comprar com envio); sem ele, basta nome e telefone
  if (completo ? profileComplete(user) : basicComplete(user)) redirect(go);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Complete seu cadastro</h1>
      <p className="text-sm text-slate-500">
        Olá{user.name ? `, ${user.name.split(" ")[0]}` : ""}! {completo ? <>Para comprar e receber suas cartas, confirme seu <strong>nome completo</strong>, <strong>CPF</strong>, <strong>telefone (WhatsApp)</strong> e <strong>endereço</strong>.</> : <>Confirme seu <strong>nome completo</strong> e <strong>telefone (WhatsApp)</strong>. CPF e endereço só serão pedidos quando você for receber suas cartas.</>}
      </p>
      <div className="card p-6">
        <ProfileForm user={user} next={go} submitLabel="Salvar e continuar" full={!!completo} />
      </div>
    </div>
  );
}
