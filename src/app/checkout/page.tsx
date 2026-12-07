import { redirect } from "next/navigation";
import { getCurrentUser, profileComplete } from "@/lib/auth";
import { infinitePayEnabled } from "@/lib/infinitepay";
import { CheckoutClient } from "./CheckoutClient";
import { walletBalance } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const user = await getCurrentUser();
  // para comprar com envio precisa de CPF e endereço (o cadastro inicial só pede nome, e-mail e telefone)
  if (user && !profileComplete(user)) redirect("/completar-cadastro?completo=1&next=/checkout");
  const wallet = user?.phone ? await walletBalance(user.phone) : { credit: 0, frete: 0 };
  return (
    <CheckoutClient
      wallet={wallet}
      demoMode={!infinitePayEnabled()}
      user={
        user && {
          name: user.name,
          email: user.email,
          cep: user.cep,
          address: `${user.street}, ${user.number}${user.complement ? ` - ${user.complement}` : ""} · ${user.neighborhood} · ${user.city}/${user.state}`,
        }
      }
    />
  );
}
