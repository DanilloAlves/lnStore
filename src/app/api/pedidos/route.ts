import { NextRequest, NextResponse } from "next/server";
import { createCJOrder } from "@/lib/cj-client";
import { getServerConfig, PUBLIC_CONFIG } from "@/lib/config";
import { saveOrderRecord } from "@/lib/orders-store";
import { gerarPixCopiaECola, gerarPixQrCodeDataUrl } from "@/lib/pix";
import type { CreateOrderPayload, OrderRecord } from "@/lib/types";
import { apenasDigitos, validarCEP, validarCPF } from "@/lib/validators";

function gerarNumeroPedido(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LN-${y}${m}${d}-${rand}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CreateOrderPayload;
    const { cliente, itens, frete } = body;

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

    if (!cliente.rua?.trim() || !cliente.numero?.trim() || !cliente.cidade?.trim() || !cliente.estado?.trim()) {
      return NextResponse.json(
        { error: "Preencha o endereço completo de entrega." },
        { status: 400 }
      );
    }

    const subtotalBrl = Math.round(
      itens.reduce((sum, item) => sum + Number(item.precoBrl) * Math.max(1, Number(item.quantidade)), 0) * 100
    ) / 100;
    const freteBrl = Math.max(0, Math.round(Number(frete.valorBrl || 0) * 100) / 100);
    const totalBrl = Math.round((subtotalBrl + freteBrl) * 100) / 100;

    const orderNumber = gerarNumeroPedido();

    const pixPayload = gerarPixCopiaECola({
      chavePix: PUBLIC_CONFIG.pixKey,
      nomeRecebedor: PUBLIC_CONFIG.pixReceiverName,
      cidadeRecebedor: PUBLIC_CONFIG.pixCity,
      valorBrl: totalBrl,
      txid: orderNumber,
      descricao: `Pedido ${orderNumber}`,
    });
    const pixQrCodeDataUrl = await gerarPixQrCodeDataUrl(pixPayload);

    const cfg = getServerConfig();
    const allRealCJ =
      cfg.cjConfigured &&
      itens.every((item) => item.vid && !item.vid.startsWith("DEMO-") && item.fonte === "cj");

    let cjOrderId: string | null = null;
    let cjOrderStatus: string | null = null;
    let cjSyncMessage =
      "Pedido salvo localmente na LNStore. Após receber o comprovante Pix, realize ou libere o despacho na CJ Dropshipping.";
    let status: OrderRecord["status"] = "aguardando_pix";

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
        });
        cjOrderId = cjRes.cjOrderId;
        cjOrderStatus = cjRes.cjOrderStatus;
        status = "sincronizado_cj";
        cjSyncMessage = `Pré-pedido sincronizado automaticamente com a CJ Dropshipping (ID: ${cjOrderId}, Status: ${cjOrderStatus}).`;
      } catch (err) {
        cjSyncMessage =
          err instanceof Error
            ? `Pedido criado na LNStore, mas a sincronização automática CJ retornou aviso: ${err.message}`
            : "Pedido criado na LNStore (sincronização CJ pendente).";
      }
    }

    const order: OrderRecord = {
      orderNumber,
      createdAt: new Date().toISOString(),
      status,
      subtotalBrl,
      freteBrl,
      totalBrl,
      freteSelecionado: frete,
      cliente,
      itens,
      pixPayload,
      pixQrCodeDataUrl,
      cjOrderId,
      cjOrderStatus,
      cjTrackingNumber: null,
      cjSyncMessage,
      fonte: allRealCJ ? "cj" : "demo",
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
