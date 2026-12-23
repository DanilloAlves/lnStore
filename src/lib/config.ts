function parseNumberEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

const defaultWhatsappNumber = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "5581999999999"
).replace(/\D/g, "");

const studioWhatsappNumber =
  (process.env.NEXT_PUBLIC_STUDIO_WHATSAPP_NUMBER || "").replace(/\D/g, "") ||
  defaultWhatsappNumber;

export const PUBLIC_CONFIG = {
  storeName: process.env.NEXT_PUBLIC_STORE_NAME || "LNStore",
  whatsappNumber: defaultWhatsappNumber,
  studioWhatsappNumber,
  pixKey: process.env.NEXT_PUBLIC_PIX_KEY || "contato@lnstore.com.br",
  pixReceiverName: process.env.NEXT_PUBLIC_PIX_RECEIVER_NAME || "LNSTORE COMERCIO",
  pixCity: process.env.NEXT_PUBLIC_PIX_CITY || "RECIFE",
  freeShippingThresholdBrl: parseNumberEnv(process.env.NEXT_PUBLIC_FREE_SHIPPING_THRESHOLD, 149.9),
};

export function getServerConfig() {
  const cjApiKey = process.env.CJ_API_KEY?.trim() || "";
  const cjAccessToken = process.env.CJ_ACCESS_TOKEN?.trim() || "";
  const cjCuratedPids = (process.env.CJ_CURATED_PIDS || "")
    .split(",")
    .map((pid) => pid.trim())
    .filter(Boolean);

  return {
    cjBaseUrl: "https://developers.cjdropshipping.com/api2.0/v1",
    cjApiKey,
    cjAccessToken,
    cjConfigured: Boolean(cjApiKey || cjAccessToken),
    cjDefaultKeyword: process.env.CJ_DEFAULT_KEYWORD?.trim() || "",
    cjCuratedPids,
    cjOrderPayType: process.env.CJ_ORDER_PAY_TYPE === "2" ? 2 : 3,
    usdToBrl: parseNumberEnv(process.env.PRICING_USD_TO_BRL, 5.65),
    estimatedShippingUsd: parseNumberEnv(process.env.PRICING_ESTIMATED_SHIPPING_USD, 4.5),
    profitMargin: parseNumberEnv(process.env.PRICING_PROFIT_MARGIN, 0.45),
    icmsRate: Math.min(Math.max(parseNumberEnv(process.env.PRICING_ICMS_RATE, 0.17), 0), 0.35),
  };
}
