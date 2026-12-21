import { NextRequest, NextResponse } from "next/server";
import { getCJProductById } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getDemoProductById } from "@/lib/demo-catalog";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const decodedId = decodeURIComponent(id);

  const runtime = await getEffectiveStoreRuntime();

  // Primeiro tenta catálogo demo caso seja um ID/SKU demo
  const demoMatch = getDemoProductById(decodedId, runtime);
  if (demoMatch) {
    return NextResponse.json({
      fonte: "demo",
      produto: demoMatch,
    });
  }

  const cfg = getServerConfig();
  if (cfg.cjConfigured) {
    try {
      const cjProduct = await getCJProductById(decodedId, runtime);
      if (cjProduct) {
        return NextResponse.json({
          fonte: "cj",
          produto: cjProduct,
        });
      }
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Não foi possível consultar o produto na CJ Dropshipping.",
        },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
}
