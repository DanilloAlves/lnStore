import { NextRequest, NextResponse } from "next/server";
import { getCJTracking } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { buildDemoTracking, findOrderRecord } from "@/lib/orders-store";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const codigo = searchParams.get("codigo")?.trim() || "";

  if (!codigo || codigo.length < 4) {
    return NextResponse.json(
      { error: "Informe um número de pedido (ex.: LN-...) ou código de rastreio válido." },
      { status: 400 }
    );
  }

  const normalized = codigo.toUpperCase();

  // 1. Verifica se existe pedido registrado na loja
  const localOrder = await findOrderRecord(normalized);
  const trackingToQuery = localOrder?.cjTrackingNumber || normalized;

  // 2. Se CJ estiver configurada e o código parecer um rastreio real (não código demo)
  const cfg = getServerConfig();
  const isDemoShortcut =
    normalized === "LN-DEMO-2026" ||
    normalized === "CJBR987654321" ||
    normalized.startsWith("DEMO");

  if (cfg.cjConfigured && !isDemoShortcut && !trackingToQuery.startsWith("LN-")) {
    try {
      const cjTrack = await getCJTracking(trackingToQuery);
      if (cjTrack) {
        return NextResponse.json({
          rastreio: {
            ...cjTrack,
            orderNumber: localOrder?.orderNumber,
          },
        });
      }
    } catch (err) {
      console.warn("Falha ao consultar rastreio na CJ:", err);
    }
  }

  // 3. Se achou o pedido local ou se é código de demonstração
  if (localOrder || isDemoShortcut) {
    return NextResponse.json({
      rastreio: buildDemoTracking(normalized, localOrder),
    });
  }

  return NextResponse.json(
    {
      error:
        "Código não encontrado. Dica: teste com LN-DEMO-2026 ou com o número de um pedido gerado no checkout.",
    },
    { status: 404 }
  );
}
