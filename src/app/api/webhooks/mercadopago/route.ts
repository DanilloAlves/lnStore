import { NextRequest, NextResponse } from "next/server";
import { getMercadoPagoPayment } from "@/lib/mercadopago";
import { findOrderRecord, saveOrderRecord } from "@/lib/orders-store";

/**
 * Webhook oficial do Mercado Pago para confirmação de pagamento em Cartão de Crédito.
 * Configure (ou o Checkout Pro envia automaticamente via notification_url).
 */
export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }

    const dataObj = (body.data as Record<string, unknown> | undefined) || {};
    const paymentId = String(
      dataObj.id || searchParams.get("data.id") || searchParams.get("id") || ""
    ).trim();

    const topic = String(
      body.type || body.topic || searchParams.get("type") || searchParams.get("topic") || ""
    );

    if (!paymentId || (topic && topic !== "payment")) {
      return NextResponse.json({ received: true });
    }

    const payment = await getMercadoPagoPayment(paymentId);
    if (!payment || !payment.externalReference) {
      return NextResponse.json({ received: true });
    }

    const order = await findOrderRecord(payment.externalReference);
    if (order) {
      const updated = {
        ...order,
        mercadoPagoPaymentId: payment.id,
        mercadoPagoStatus: payment.status,
        status:
          payment.status === "approved"
            ? ("pago_cartao" as const)
            : order.status,
      };
      await saveOrderRecord(updated);
    }

    return NextResponse.json({ received: true, status: payment.status });
  } catch {
    return NextResponse.json({ received: true });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "mercadopago" });
}
