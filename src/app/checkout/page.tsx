import { CheckoutClient } from "@/components/CheckoutClient";

export const metadata = {
  title: "Checkout Pix | LNStore",
  description: "Finalize seu pedido na LNStore com QR Code Pix e envio rastreado pela CJ Dropshipping.",
};

export default function CheckoutPage() {
  return <CheckoutClient />;
}
