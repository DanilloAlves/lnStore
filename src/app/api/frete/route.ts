import { NextRequest, NextResponse } from "next/server";
import { calculateCJFreight } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getDemoFreightOptions } from "@/lib/demo-catalog";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";
import { apenasDigitos, validarCEP } from "@/lib/validators";

interface FreightRequestBody {
  cep?: string;
  subtotalBrl?: number;
  itens?: Array<{
    vid: string;
    quantity: number;
    fonte?: "cj" | "demo";
  }>;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as FreightRequestBody;
    const cep = apenasDigitos(body.cep || "");

    if (!validarCEP(cep)) {
      return NextResponse.json(
        { error: "Informe um CEP válido com 8 dígitos." },
        { status: 400 }
      );
    }

    const subtotalBrl = Number(body.subtotalBrl || 0);
    const itens = Array.isArray(body.itens) ? body.itens : [];
    const cfg = getServerConfig();
    const runtime = await getEffectiveStoreRuntime();
    const freeThreshold = runtime.settings.freeShippingThresholdBrl;

    const hasOnlyRealCJItems =
      cfg.cjConfigured &&
      itens.length > 0 &&
      itens.every((item) => item.vid && !item.vid.startsWith("DEMO-") && item.fonte !== "demo");

    if (hasOnlyRealCJItems) {
      try {
        const cjOptions = await calculateCJFreight({
          zip: cep,
          products: itens.map((i) => ({ vid: i.vid, quantity: Math.max(1, i.quantity) })),
          subtotalBrl,
          freeShippingThresholdBrl: freeThreshold,
          usdToBrl: runtime.exchangeRate.cotacaoEfetiva,
        });

        if (cjOptions.length > 0) {
          return NextResponse.json({
            fonte: "cj",
            cep,
            opcoes: cjOptions,
          });
        }
      } catch (err) {
        console.warn("Fallback para tabela de frete demo:", err);
      }
    }

    const opcoes = getDemoFreightOptions(subtotalBrl, freeThreshold);
    return NextResponse.json({
      fonte: "demo",
      cep,
      opcoes,
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao processar o cálculo de frete." },
      { status: 400 }
    );
  }
}
