import { getServerConfig } from "./config";
import type { PricingBreakdown } from "./types";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Arredondamento psicológico para varejo brasileiro (ex.: 58.32 -> 59.90)
 */
export function arredondarPsicologico(valor: number): number {
  if (valor <= 10) return round2(Math.ceil(valor) - 0.1);
  const inteiro = Math.floor(valor);
  const decimal = valor - inteiro;
  if (decimal <= 0.4) {
    return round2(inteiro + 0.9);
  }
  return round2(inteiro + 1 + 0.9);
}

/**
 * Calcula preço de venda em BRL considerando:
 * - Custo do produto em USD na CJ Dropshipping
 * - Frete internacional médio estimado em USD
 * - Regra do programa Remessa Conforme (Brasil):
 *   - Até US$ 50,00: 20% Imposto de Importação (II)
 *   - Acima de US$ 50,00: 60% II com parcela dedutível de US$ 20,00
 *   - ICMS calculado "por dentro": (Base + II) / (1 - icmsRate) * icmsRate
 * - Margem de lucro configurável
 */
export function calcularPrecoBrasil(
  custoProdutoUsd: number,
  options?: {
    freteEstimadoUsd?: number;
    cotacaoUsdBrl?: number;
    margemLucro?: number;
    icmsRate?: number;
    arredondar?: boolean;
  }
): PricingBreakdown {
  const cfg = getServerConfig();
  const usdToBrl = options?.cotacaoUsdBrl ?? cfg.usdToBrl;
  const freteUsd = options?.freteEstimadoUsd ?? cfg.estimatedShippingUsd;
  const margem = options?.margemLucro ?? cfg.profitMargin;
  const icmsRate = options?.icmsRate ?? cfg.icmsRate;
  const arredondar = options?.arredondar ?? true;

  const baseUsd = Math.max(0.5, custoProdutoUsd) + Math.max(0, freteUsd);
  const baseAduaneiraBrl = baseUsd * usdToBrl;

  // Imposto de Importação (Remessa Conforme)
  let impostoImportacaoUsd = 0;
  if (baseUsd <= 50) {
    impostoImportacaoUsd = baseUsd * 0.2;
  } else {
    impostoImportacaoUsd = Math.max(0, baseUsd * 0.6 - 20);
  }
  const impostoImportacaoBrl = impostoImportacaoUsd * usdToBrl;

  // ICMS calculado por dentro sobre (valor aduaneiro + II)
  const subtotalComII = baseAduaneiraBrl + impostoImportacaoBrl;
  const baseIcms = subtotalComII / (1 - icmsRate);
  const icmsBrl = baseIcms - subtotalComII;

  const impostosTotaisBrl = impostoImportacaoBrl + icmsBrl;
  const custoTotalComImpostosBrl = baseAduaneiraBrl + impostosTotaisBrl;

  const brutoVenda = custoTotalComImpostosBrl * (1 + margem);
  const precoSugeridoBrl = arredondar ? arredondarPsicologico(brutoVenda) : round2(brutoVenda);
  const precoOriginalBrl = arredondarPsicologico(precoSugeridoBrl * 1.24);

  return {
    custoProdutoUsd: round2(custoProdutoUsd),
    freteEstimadoUsd: round2(freteUsd),
    cotacaoUsdBrl: round2(usdToBrl),
    baseAduaneiraBrl: round2(baseAduaneiraBrl),
    impostoImportacaoBrl: round2(impostoImportacaoBrl),
    icmsBrl: round2(icmsBrl),
    impostosTotaisBrl: round2(impostosTotaisBrl),
    custoTotalComImpostosBrl: round2(custoTotalComImpostosBrl),
    margemLucroPercent: round2(margem * 100),
    precoSugeridoBrl,
    precoOriginalBrl,
  };
}

/**
 * Converte valores de preço retornados pela CJ (ex.: "12.50", "8.40 - 15.90", 9.99)
 */
export function parseCJPriceUsd(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string") return 0;
  const match = raw.replace(/,/g, ".").match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}
