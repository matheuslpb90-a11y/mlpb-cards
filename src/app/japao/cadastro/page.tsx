import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { jpProfileMissing } from "@/lib/jp/db";
import { clientProfile } from "@/lib/jp/client-data";
import { JpSignupForm } from "./JpSignupForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cadastro — MLPB Japão" };

export default async function JpCadastro() {
  const user = await requireUser("/japao/cadastro");
  const profile = await clientProfile(user.id);
  const missing = jpProfileMissing(user, !!profile);
  if (missing.length === 0) redirect("/japao");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <p className="text-sm font-semibold text-brand">🇯🇵 MLPB Japão</p>
        <h1 className="text-2xl font-bold">Cadastro do serviço de encomenda</h1>
        <p className="mt-1 text-sm text-slate-500">
          Para encomendar do Japão precisamos do seu <strong>CPF</strong>, <strong>WhatsApp</strong> e <strong>endereço completo</strong> (usados no envio e na importação). Falta: {missing.join(", ")}.
        </p>
      </div>
      <div className="card p-5">
        <JpSignupForm user={user} />
      </div>
    </div>
  );
}
