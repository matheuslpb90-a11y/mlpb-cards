import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { clientProfile } from "@/lib/jp/client-data";
import { PasswordForm } from "@/components/jp/PasswordForm";
import { ProfileForm } from "@/app/minha-conta/ProfileForm";

export const metadata = { title: "Dados — MLPB Japão" };

export default async function JpDados() {
  const user = await requireUser("/japao/dados");
  const profile = await clientProfile(user.id);
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Meu perfil e endereço</h2>
        <p className="text-xs text-slate-500">E-mail da conta: {user.email}</p>
        <ProfileForm user={user} full />
      </section>
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Trocar senha</h2>
        <PasswordForm google={!!user.googleId} />
      </section>
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Exportar relatório</h2>
        <p className="text-sm text-slate-500">Seus itens com data, condição, quantidade, valor pago, economia, status, pacote, tipo de envio (individual ou em grupo) e rastreio, mais o frete pago por pacote. O imposto não aparece: ele é pago direto aos Correios. Deixe as datas em branco para baixar tudo.</p>
        <form action="/api/japao/relatorio" method="get" className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">De</label><input type="date" name="de" className="input" /></div>
            <div><label className="label">Até</label><input type="date" name="ate" className="input" /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button name="formato" value="xlsx" className="btn-primary flex-1 sm:flex-none">⬇️ Exportar .xlsx</button>
            <button name="formato" value="csv" className="btn-outline flex-1 sm:flex-none">⬇️ .csv itens</button>
            <button name="tabela" value="fretes" className="btn-outline flex-1 sm:flex-none">⬇️ .csv fretes</button>
          </div>
        </form>
      </section>
      <p className="text-xs text-slate-500">
        Você aceitou os <Link href="/japao/termos" className="underline">Termos do serviço</Link> e a <Link href="/japao/privacidade" className="underline">Política de Privacidade</Link>
        {profile && <> em {profile.termsAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</>}. Para pedir a exclusão dos seus dados, fale com a loja no WhatsApp.
      </p>
    </div>
  );
}
