import type { Product, ShippingOrigin } from "./types";

/**
 * Infere se o envio é Nacional (Brasil) ou Internacional e extrai prazo mínimo/máximo em dias
 * a partir da fonte do produto, descrição e texto de prazo.
 */
export function inferShippingOrigin(product: Product): ShippingOrigin {
  if (product.origemEnvio === "nacional" || product.origemEnvio === "internacional") {
    return product.origemEnvio;
  }

  const text = `${product.titulo} ${product.descricaoCurta} ${product.prazoEntrega} ${product.fornecedorNome || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    /(internacional|envio da china|envio internacional|armazem china|importado|fabrica china|remessa conforme)/.test(
      text
    )
  ) {
    return "internacional";
  }

  if (product.fonte === "shopee") {
    return "nacional";
  }

  if (
    product.fonte === "aliexpress" ||
    product.fonte === "dhgate" ||
    product.fonte === "banggood" ||
    product.fonte === "1688" ||
    product.fonte === "cj"
  ) {
    return "internacional";
  }

  if (product.custoMoeda === "BRL" && /(brasil|nacional|dias uteis)/.test(text)) {
    return "nacional";
  }

  return "internacional";
}

export function parseDeliveryDaysRange(
  prazoText: string,
  origin: ShippingOrigin
): { min: number; max: number } {
  const nums = Array.from(String(prazoText || "").matchAll(/\d+/g))
    .map((m) => Number(m[0]))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 120);

  if (nums.length >= 2) {
    return { min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]) };
  }
  if (nums.length === 1) {
    return { min: nums[0], max: nums[0] };
  }

  return origin === "nacional" ? { min: 5, max: 12 } : { min: 12, max: 25 };
}

export function enrichProductShippingMetadata(product: Product): Product {
  const origemEnvio = inferShippingOrigin(product);
  const range =
    product.prazoMinDias && product.prazoMaxDias
      ? { min: product.prazoMinDias, max: product.prazoMaxDias }
      : parseDeliveryDaysRange(product.prazoEntrega, origemEnvio);

  return {
    ...product,
    origemEnvio,
    prazoMinDias: range.min,
    prazoMaxDias: range.max,
  };
}

export type DeliveryFilterKey = "todos" | "ate-10" | "ate-15" | "ate-20" | "acima-20";

export function matchesDeliveryFilter(
  product: Product,
  filter: DeliveryFilterKey
): boolean {
  if (!filter || filter === "todos") return true;
  const maxDays = product.prazoMaxDias ?? parseDeliveryDaysRange(product.prazoEntrega, inferShippingOrigin(product)).max;
  const minDays = product.prazoMinDias ?? parseDeliveryDaysRange(product.prazoEntrega, inferShippingOrigin(product)).min;

  switch (filter) {
    case "ate-10":
      return minDays <= 10 && maxDays <= 14;
    case "ate-15":
      return maxDays <= 16;
    case "ate-20":
      return maxDays <= 22;
    case "acima-20":
      return maxDays > 20;
    default:
      return true;
  }
}
