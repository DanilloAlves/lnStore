import type { CartItem, CheckoutCustomer, FreightOption } from "./types";
import { apenasDigitos } from "./validators";

const MP_API_BASE = "https://api.mercadopago.com";

export function getMercadoPagoAccessToken(): string {
  return process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim() || "";
}

export function isMercadoPagoConfigured(): boolean {
  return Boolean(getMercadoPagoAccessToken());
}

export interface MercadoPagoPreferenceResult {
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint?: string;
}

/**
 * Cria uma preferência oficial do Mercado Pago Checkout Pro (Cartão de Crédito parcelado)
 * via POST https://api.mercadopago.com/checkout/preferences
 */
export async function createMercadoPagoPreference(params: {
  orderNumber: string;
  baseUrl: string;
  cliente: CheckoutCustomer;
  itens: CartItem[];
  frete: FreightOption;
  maxInstallments: number;
}): Promise<MercadoPagoPreferenceResult> {
  const token = getMercadoPagoAccessToken();
  if (!token) {
    throw new Error(
      "MERCADO_PAGO_ACCESS_TOKEN não configurado nas variáveis de ambiente da Vercel."
    );
  }

  const cleanBaseUrl = params.baseUrl.replace(/\/$/, "");
  const isLocalhost =
    cleanBaseUrl.includes("localhost") || cleanBaseUrl.includes("127.0.0.1");

  const mpItems: Array<Record<string, unknown>> = params.itens.map((item) => ({
    id: item.sku || item.vid,
    title: `${item.titulo}${item.varianteNome && item.varianteNome !== "Padrão" ? ` (${item.varianteNome})` : ""}`.slice(
      0,
      250
    ),
    quantity: Math.max(1, Number(item.quantidade)),
    currency_id: "BRL",
    unit_price: Math.round(Number(item.precoBrl) * 100) / 100,
    picture_url: item.imagem.startsWith("http")
      ? item.imagem
      : `${cleanBaseUrl}${item.imagem}`,
  }));

  if (params.frete.valorBrl > 0) {
    mpItems.push({
      id: "FRETE-INTERNACIONAL",
      title: `Frete: ${params.frete.nome}`.slice(0, 250),
      quantity: 1,
      currency_id: "BRL",
      unit_price: Math.round(Number(params.frete.valorBrl) * 100) / 100,
    });
  }

  const phoneDigits = apenasDigitos(params.cliente.whatsapp);
  const cpfDigits = apenasDigitos(params.cliente.cpf);
  const nameParts = params.cliente.nomeCompleto.trim().split(/\s+/);
  const firstName = nameParts[0] || "Cliente";
  const lastName = nameParts.slice(1).join(" ") || "LNStore";

  const payload: Record<string, unknown> = {
    items: mpItems,
    payer: {
      name: firstName,
      surname: lastName,
      email: params.cliente.email,
      phone: {
        area_code: phoneDigits.slice(0, 2),
        number: phoneDigits.slice(2),
      },
      identification: {
        type: "CPF",
        number: cpfDigits,
      },
      address: {
        zip_code: apenasDigitos(params.cliente.cep),
        street_name: params.cliente.rua,
        street_number: Number(apenasDigitos(params.cliente.numero)) || 0,
      },
    },
    payment_methods: {
      installments: Math.min(Math.max(Math.round(params.maxInstallments || 12), 1), 12),
      excluded_payment_types: [{ id: "ticket" }],
    },
    back_urls: {
      success: `${cleanBaseUrl}/checkout/retorno?status=approved&pedido=${encodeURIComponent(params.orderNumber)}`,
      pending: `${cleanBaseUrl}/checkout/retorno?status=pending&pedido=${encodeURIComponent(params.orderNumber)}`,
      failure: `${cleanBaseUrl}/checkout/retorno?status=failure&pedido=${encodeURIComponent(params.orderNumber)}`,
    },
    external_reference: params.orderNumber,
    statement_descriptor: "LNSTORE",
  };

  // Mercado Pago exige URL HTTPS pública para auto_return e notification_url
  if (!isLocalhost && cleanBaseUrl.startsWith("https://")) {
    payload.auto_return = "approved";
    payload.notification_url = `${cleanBaseUrl}/api/webhooks/mercadopago`;
  }

  const resp = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const data = (await resp.json()) as {
    id?: string;
    init_point?: string;
    sandbox_init_point?: string;
    message?: string;
    cause?: Array<{ description?: string }>;
  };

  if (!resp.ok || !data.id || !data.init_point) {
    const detail =
      data.cause?.[0]?.description || data.message || `HTTP ${resp.status}`;
    throw new Error(`Mercado Pago recusou a criação do checkout: ${detail}`);
  }

  const isTestToken = token.startsWith("TEST-");
  return {
    preferenceId: data.id,
    initPoint: isTestToken && data.sandbox_init_point ? data.sandbox_init_point : data.init_point,
    sandboxInitPoint: data.sandbox_init_point,
  };
}

export async function getMercadoPagoPayment(paymentId: string): Promise<{
  id: string;
  status: string;
  externalReference?: string;
  transactionAmount?: number;
} | null> {
  const token = getMercadoPagoAccessToken();
  if (!token) return null;

  const resp = await fetch(
    `${MP_API_BASE}/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    }
  );
  if (!resp.ok) return null;

  const data = (await resp.json()) as {
    id?: number | string;
    status?: string;
    external_reference?: string;
    transaction_amount?: number;
  };

  return {
    id: String(data.id || paymentId),
    status: String(data.status || "pending"),
    externalReference: data.external_reference,
    transactionAmount: data.transaction_amount,
  };
}
