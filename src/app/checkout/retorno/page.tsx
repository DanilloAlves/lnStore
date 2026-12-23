import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  MessageCircle,
  PackageSearch,
  XCircle,
} from "lucide-react";
import { PUBLIC_CONFIG } from "@/lib/config";
import { criarLinkWhatsApp } from "@/lib/validators";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Retorno do Pagamento | LNStore • Studio Laura Nascimento",
  description: "Status do seu pagamento via Mercado Pago na LNStore.",
};

export default async function CheckoutReturnPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    collection_status?: string;
    pedido?: string;
    external_reference?: string;
    payment_id?: string;
  }>;
}) {
  const sp = await searchParams;
  const rawStatus = (sp.status || sp.collection_status || "pending").toLowerCase();
  const orderNumber = sp.pedido || sp.external_reference || "";
  const paymentId = sp.payment_id || "";

  const isApproved = rawStatus === "approved" || rawStatus === "success";
  const isFailure = rawStatus === "failure" || rawStatus === "rejected";

  const msgWhats = `Olá! Finalizei meu pagamento via Cartão de Crédito (Mercado Pago) na *${PUBLIC_CONFIG.storeName}*:\n• Pedido: ${orderNumber || "(não informado)"}\n${paymentId ? `• ID Pagamento MP: ${paymentId}\n` : ""}Gostaria de confirmar o status do envio!`;

  return (
    <main className="mx-auto max-w-2xl px-4 py-14">
      <div className="rounded-3xl border border-[#ead6ca] bg-white p-8 sm:p-10 text-center shadow-sm">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
            isApproved
              ? "bg-[#f6e4da] text-[#986432]"
              : isFailure
                ? "bg-rose-100 text-rose-700"
                : "bg-amber-100 text-amber-700"
          }`}
        >
          {isApproved ? (
            <CheckCircle2 className="h-9 w-9" />
          ) : isFailure ? (
            <XCircle className="h-9 w-9" />
          ) : (
            <Clock className="h-9 w-9" />
          )}
        </div>

        <h1 className="font-serif-brand mt-5 text-2xl sm:text-3xl font-bold text-[#3b2117]">
          {isApproved
            ? "Pagamento Aprovado!"
            : isFailure
              ? "Pagamento não concluído"
              : "Pagamento em Análise"}
        </h1>

        {orderNumber && (
          <p className="mt-2 inline-block rounded-full bg-[#faf0ea] border border-[#ead6ca] px-4 py-1 font-mono text-xs font-bold text-[#3b2117]">
            Pedido {orderNumber}
          </p>
        )}

        <p className="mt-3 text-sm text-[#6e4b3c] leading-relaxed">
          {isApproved
            ? "Recebemos a confirmação do seu cartão de crédito pelo Mercado Pago. Agora vamos preparar o envio do seu pedido com código de rastreio."
            : isFailure
              ? "O pagamento no cartão foi cancelado ou recusado pela operadora. Você pode tentar novamente com outro cartão ou finalizar via Pix instantâneo."
              : "Seu pagamento está sendo processado pelo Mercado Pago. Assim que for aprovado, iniciaremos o envio."}
        </p>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {orderNumber && !isFailure && (
            <Link
              href={`/rastreio?codigo=${encodeURIComponent(orderNumber)}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3b2117] px-5 py-3 text-sm font-bold text-[#fdf8f5] hover:bg-[#543022]"
            >
              <PackageSearch className="h-4 w-4 text-[#e7be8a]" />
              Acompanhar Pedido
            </Link>
          )}

          {isFailure && (
            <Link
              href="/checkout"
              className="inline-flex items-center justify-center rounded-xl bg-[#3b2117] px-5 py-3 text-sm font-bold text-[#fdf8f5] hover:bg-[#543022]"
            >
              Tentar Novamente
            </Link>
          )}

          <a
            href={criarLinkWhatsApp(msgWhats)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-5 py-3 text-sm font-bold text-white hover:brightness-105"
          >
            <MessageCircle className="h-4 w-4" />
            Falar no WhatsApp
          </a>
        </div>

        <Link
          href="/"
          className="mt-6 inline-block text-xs font-semibold text-[#7d5847] hover:text-[#3b2117]"
        >
          Voltar para a Vitrine
        </Link>
      </div>
    </main>
  );
}
