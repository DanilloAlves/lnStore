import { NextRequest, NextResponse } from "next/server";
import { createBanggoodOrder, isBanggoodConfigured } from "@/lib/banggood-client";
import { createCJOrder } from "@/lib/cj-client";
import { getServerConfig, PUBLIC_CONFIG } from "@/lib/config";
import {
  createMercadoPagoPreference,
  isMercadoPagoConfigured,
} from "@/lib/mercadopago";
import { saveOrderRecord } from "@/lib/orders-store";
import { gerarPixCopiaECola, gerarPixQrCodeDataUrl } from "@/lib/pix";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";
import type { CreateOrderPayload, OrderRecord, PaymentMethod } from "@/lib/types";
import { apenasDigitos, validarCEP, validarCPF } from "@/lib/validators";

function gerarNumeroPedido(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LN-${y}${m}${d}-${rand}`;
}

function resolveRequestBaseUrl(req: NextRequest): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl) return envUrl.replace(/\/$/, "");
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CreateOrderPayload;
    const { cliente, itens, frete } = body;
    const metodoPagamento: PaymentMethod =
      body.metodoPagamento === "credit_card" ? "credit_card" : "pix";

    if (!cliente || !Array.isArray(itens) || itens.length === 0 || !frete) {
      return NextResponse.json(
        { error: "Dados incompletos para gerar o pedido." },
        { status: 400 }
      );
    }

    if (!cliente.nomeCompleto?.trim() || cliente.nomeCompleto.trim().length < 3) {
      return NextResponse.json({ error: "Informe seu nome completo." }, { status: 400 });
    }

    if (!validarCPF(cliente.cpf || "")) {
      return NextResponse.json(
        { error: "CPF inválido. O CPF é obrigatório para despacho internacional no Brasil." },
        { status: 400 }
      );
    }

    if (!validarCEP(cliente.cep || "")) {
      return NextResponse.json({ error: "CEP inválido." }, { status: 400 });
    }

    if (apenasDigitos(cliente.whatsapp || "").length < 10) {
      return NextResponse.json(
        { error: "Informe um WhatsApp válido com DDD." },
        { status: 400 }
      );
    }

    if (
      !cliente.rua?.trim() ||
      !cliente.numero?.trim() ||
      !cliente.cidade?.trim() ||
      !cliente.estado?.trim()
    ) {
      return NextResponse.json(
        { error: "Preencha o endereço completo de entrega." },
        { status: 400 }
      );
    }

    const runtime = await getEffectiveStoreRuntime();

    if (metodoPagamento === "credit_card") {
      if (!runtime.settings.creditCardEnabled) {
        return NextResponse.json(
          { error: "O pagamento por cartão de crédito está temporariamente desativado." },
          { status: 400 }
        );
      }
      if (!isMercadoPagoConfigured()) {
        return NextResponse.json(
          {
            error:
              "Mercado Pago ainda não está conectado (falta cadastrar MERCADO_PAGO_ACCESS_TOKEN na Vercel). Por enquanto, finalize via Pix.",
          },
          { status: 503 }
        );
      }
    }

    const subtotalBrl =
      Math.round(
        itens.reduce(
          (sum, item) => sum + Number(item.precoBrl) * Math.max(1, Number(item.quantidade)),
          0
        ) * 100
      ) / 100;

    const descontoPixBrl =
      metodoPagamento === "pix" && runtime.settings.pixDiscountPercent > 0
        ? Math.round(subtotalBrl * (runtime.settings.pixDiscountPercent / 100) * 100) / 100
        : 0;

    const freteBrl = Math.max(0, Math.round(Number(frete.valorBrl || 0) * 100) / 100);
    const totalBrl = Math.max(
      0.01,
      Math.round((subtotalBrl - descontoPixBrl + freteBrl) * 100) / 100
    );

    const orderNumber = gerarNumeroPedido();

    // Gera Pix Copia e Cola (sempre disponível como opção/fallback)
    const pixPayload = gerarPixCopiaECola({
      chavePix: PUBLIC_CONFIG.pixKey,
      nomeRecebedor: PUBLIC_CONFIG.pixReceiverName,
      cidadeRecebedor: PUBLIC_CONFIG.pixCity,
      valorBrl: totalBrl,
      txid: orderNumber,
      descricao: `Pedido ${orderNumber}`,
    });
    const pixQrCodeDataUrl = await gerarPixQrCodeDataUrl(pixPayload);

    // Se Cartão de Crédito, cria preferência oficial no Mercado Pago Checkout Pro
    let mercadoPagoPreferenceId: string | null = null;
    let mercadoPagoInitPoint: string | null = null;
    let mercadoPagoStatus: string | null = null;

    if (metodoPagamento === "credit_card") {
      const mp = await createMercadoPagoPreference({
        orderNumber,
        baseUrl: resolveRequestBaseUrl(req),
        cliente,
        itens,
        frete,
        maxInstallments: runtime.settings.maxInstallments,
      });
      mercadoPagoPreferenceId = mp.preferenceId;
      mercadoPagoInitPoint = mp.initPoint;
      mercadoPagoStatus = "pending";
    }

    const cfg = getServerConfig();
    const allRealCJ =
      cfg.cjConfigured &&
      itens.every((item) => item.vid && !item.vid.startsWith("DEMO-") && item.fonte === "cj");

    let cjOrderId: string | null = null;
    let cjOrderStatus: string | null = null;
    let cjSyncMessage =
      metodoPagamento === "credit_card"
        ? "Pedido criado na LNStore. Redirecionando para o pagamento seguro em cartão no Mercado Pago."
        : "Pedido salvo na LNStore. Após o comprovante Pix, realize ou libere o despacho com o fornecedor.";
    let status: OrderRecord["status"] =
      metodoPagamento === "credit_card" ? "aguardando_cartao" : "aguardando_pix";

    const allRealBanggood =
      isBanggoodConfigured() &&
      itens.every((item) => item.fonte === "banggood" && item.productId.startsWith("BG-"));

    // Para pagamento com cartão, sempre cria na CJ como pré-pedido seguro (payType 3) até confirmação
    if (allRealCJ) {
      try {
        const cjRes = await createCJOrder({
          orderNumber,
          cliente,
          logisticName: frete.transportadoraCJ || "CJPacket Ordinary",
          products: itens.map((item) => ({
            vid: item.vid,
            quantity: Math.max(1, item.quantidade),
          })),
          payType: metodoPagamento === "credit_card" ? 3 : runtime.settings.cjOrderPayType,
        });
        cjOrderId = cjRes.cjOrderId;
        cjOrderStatus = cjRes.cjOrderStatus;
        if (metodoPagamento === "pix") {
          status = "sincronizado_cj";
        }
        cjSyncMessage = `Pré-pedido sincronizado automaticamente com a CJ Dropshipping (ID: ${cjOrderId}, Status: ${cjOrderStatus}).`;
      } catch (err) {
        cjSyncMessage =
          err instanceof Error
            ? `Pedido criado na LNStore, mas a sincronização automática CJ retornou aviso: ${err.message}`
            : "Pedido criado na LNStore (sincronização CJ pendente).";
      }
    } else if (allRealBanggood) {
      try {
        const bgRes = await createBanggoodOrder({
          orderNumber,
          cliente,
          products: itens.map((item) => ({
            productId: item.productId,
            quantity: Math.max(1, item.quantidade),
          })),
        });
        cjOrderId = bgRes.banggoodOrderId;
        cjOrderStatus = "BANGGOOD_IMPORTED";
        cjSyncMessage = `Pedido importado automaticamente na Banggood (ID: ${bgRes.banggoodOrderId}).`;
      } catch (err) {
        cjSyncMessage =
          err instanceof Error
            ? `Pedido criado na LNStore, mas a sincronização Banggood retornou aviso: ${err.message}`
            : "Pedido criado na LNStore (sincronização Banggood pendente).";
      }
    }

    const order: OrderRecord = {
      orderNumber,
      createdAt: new Date().toISOString(),
      status,
      metodoPagamento,
      subtotalBrl,
      descontoPixBrl,
      freteBrl,
      totalBrl,
      freteSelecionado: frete,
      cliente,
      itens,
      pixPayload,
      pixQrCodeDataUrl,
      mercadoPagoPreferenceId,
      mercadoPagoInitPoint,
      mercadoPagoPaymentId: null,
      mercadoPagoStatus,
      cjOrderId,
      cjOrderStatus,
      cjTrackingNumber: null,
      cjSyncMessage,
      fonte: allRealCJ ? "cj" : itens[0]?.fonte || "demo",
    };

    await saveOrderRecord(order);

    return NextResponse.json({ pedido: order }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Não foi possível finalizar o pedido.",
      },
      { status: 500 }
    );
  }
}
