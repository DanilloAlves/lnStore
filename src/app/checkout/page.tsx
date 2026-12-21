import { CheckoutClient } from "@/components/CheckoutClient";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Checkout Seguro | LNStore",
  description:
    "Finalize seu pedido na LNStore via Pix ou Cartão de Crédito parcelado pelo Mercado Pago.",
};

export default async function CheckoutPage() {
  const runtime = await getEffectiveStoreRuntime();
  return (
    <CheckoutClient
      paymentOptions={getPublicPaymentOptions(runtime)}
      freeShippingThresholdBrl={runtime.settings.freeShippingThresholdBrl}
    />
  );
}
