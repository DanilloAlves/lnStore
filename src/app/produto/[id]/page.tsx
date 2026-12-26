import { notFound } from "next/navigation";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getUnifiedProductById } from "@/lib/catalog";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const [runtime, isAdmin] = await Promise.all([
    getEffectiveStoreRuntime(),
    isAdminAuthenticated(),
  ]);

  const product = await getUnifiedProductById(decodedId, runtime);
  if (!product) {
    notFound();
  }

  const isEditableCustomProduct =
    isAdmin &&
    runtime.settings.customSupplierProducts.some((p) => p.id === product.id);

  return (
    <ProductDetailClient
      product={product}
      paymentOptions={getPublicPaymentOptions(runtime)}
      canEdit={isEditableCustomProduct}
    />
  );
}
