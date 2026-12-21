import { NextRequest, NextResponse } from "next/server";
import { getUnifiedProductById } from "@/lib/catalog";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const decodedId = decodeURIComponent(id);
  const runtime = await getEffectiveStoreRuntime();

  const produto = await getUnifiedProductById(decodedId, runtime);
  if (!produto) {
    return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  }

  return NextResponse.json({
    fonte: produto.fonte,
    paymentOptions: getPublicPaymentOptions(runtime),
    produto,
  });
}
