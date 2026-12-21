export interface LiveExchangeRate {
  cotacaoBase: number;
  spreadPercent: number;
  cotacaoEfetiva: number;
  cotacaoCnyBase: number;
  cotacaoCnyEfetiva: number;
  fonte: "awesomeapi" | "er-api" | "manual";
  atualizadoEm: string;
}

interface CachedRate {
  cotacaoBase: number;
  cotacaoCnyBase: number;
  fonte: "awesomeapi" | "er-api";
  atualizadoEm: string;
  fetchedAt: number;
}

const RATE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const DEFAULT_CNY_PER_USD = 7.2;

const globalRate = globalThis as unknown as {
  __lnstoreUsdCache?: CachedRate;
};

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fetchFromAwesomeApi(): Promise<{
  usdRate: number;
  cnyRate: number;
  updatedAt: string;
} | null> {
  try {
    const resp = await fetch(
      "https://economia.awesomeapi.com.br/json/last/USD-BRL,CNY-BRL",
      {
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      USDBRL?: { ask?: string; bid?: string; create_date?: string };
      CNYBRL?: { ask?: string; bid?: string };
    };
    const usd = Number(data?.USDBRL?.ask || data?.USDBRL?.bid);
    if (!Number.isFinite(usd) || usd < 1 || usd > 25) return null;

    const cnyRaw = Number(data?.CNYBRL?.ask || data?.CNYBRL?.bid);
    const cny =
      Number.isFinite(cnyRaw) && cnyRaw > 0.1 && cnyRaw < 5
        ? cnyRaw
        : usd / DEFAULT_CNY_PER_USD;

    return {
      usdRate: round4(usd),
      cnyRate: round4(cny),
      updatedAt: data.USDBRL?.create_date || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function fetchFromOpenErApi(): Promise<{
  usdRate: number;
  cnyRate: number;
  updatedAt: string;
} | null> {
  try {
    const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      rates?: { BRL?: number; CNY?: number };
      time_last_update_utc?: string;
    };
    const usd = Number(data?.rates?.BRL);
    if (!Number.isFinite(usd) || usd < 1 || usd > 25) return null;
    const cnyPerUsd = Number(data?.rates?.CNY);
    const cny =
      Number.isFinite(cnyPerUsd) && cnyPerUsd > 1
        ? usd / cnyPerUsd
        : usd / DEFAULT_CNY_PER_USD;

    return {
      usdRate: round4(usd),
      cnyRate: round4(cny),
      updatedAt: data.time_last_update_utc || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function getLiveUsdRate(options: {
  mode: "auto" | "manual";
  manualRate: number;
  spreadPercent: number;
  forceRefresh?: boolean;
}): Promise<LiveExchangeRate> {
  const spreadPercent = Math.min(Math.max(Number(options.spreadPercent) || 0, 0), 30);
  const manualRate = Math.max(1, Number(options.manualRate) || 5.65);

  if (options.mode === "manual") {
    const cnyManual = round4(manualRate / DEFAULT_CNY_PER_USD);
    return {
      cotacaoBase: round2(manualRate),
      spreadPercent,
      cotacaoEfetiva: round2(manualRate),
      cotacaoCnyBase: round2(cnyManual),
      cotacaoCnyEfetiva: round2(cnyManual),
      fonte: "manual",
      atualizadoEm: new Date().toISOString(),
    };
  }

  const cached = globalRate.__lnstoreUsdCache;
  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt < RATE_TTL_MS) {
    return {
      cotacaoBase: round2(cached.cotacaoBase),
      spreadPercent,
      cotacaoEfetiva: round2(cached.cotacaoBase * (1 + spreadPercent / 100)),
      cotacaoCnyBase: round2(cached.cotacaoCnyBase),
      cotacaoCnyEfetiva: round2(cached.cotacaoCnyBase * (1 + spreadPercent / 100)),
      fonte: cached.fonte,
      atualizadoEm: cached.atualizadoEm,
    };
  }

  const awesome = await fetchFromAwesomeApi();
  if (awesome) {
    globalRate.__lnstoreUsdCache = {
      cotacaoBase: awesome.usdRate,
      cotacaoCnyBase: awesome.cnyRate,
      fonte: "awesomeapi",
      atualizadoEm: awesome.updatedAt,
      fetchedAt: Date.now(),
    };
    return {
      cotacaoBase: round2(awesome.usdRate),
      spreadPercent,
      cotacaoEfetiva: round2(awesome.usdRate * (1 + spreadPercent / 100)),
      cotacaoCnyBase: round2(awesome.cnyRate),
      cotacaoCnyEfetiva: round2(awesome.cnyRate * (1 + spreadPercent / 100)),
      fonte: "awesomeapi",
      atualizadoEm: awesome.updatedAt,
    };
  }

  const erApi = await fetchFromOpenErApi();
  if (erApi) {
    globalRate.__lnstoreUsdCache = {
      cotacaoBase: erApi.usdRate,
      cotacaoCnyBase: erApi.cnyRate,
      fonte: "er-api",
      atualizadoEm: erApi.updatedAt,
      fetchedAt: Date.now(),
    };
    return {
      cotacaoBase: round2(erApi.usdRate),
      spreadPercent,
      cotacaoEfetiva: round2(erApi.usdRate * (1 + spreadPercent / 100)),
      cotacaoCnyBase: round2(erApi.cnyRate),
      cotacaoCnyEfetiva: round2(erApi.cnyRate * (1 + spreadPercent / 100)),
      fonte: "er-api",
      atualizadoEm: erApi.updatedAt,
    };
  }

  if (cached) {
    return {
      cotacaoBase: round2(cached.cotacaoBase),
      spreadPercent,
      cotacaoEfetiva: round2(cached.cotacaoBase * (1 + spreadPercent / 100)),
      cotacaoCnyBase: round2(cached.cotacaoCnyBase),
      cotacaoCnyEfetiva: round2(cached.cotacaoCnyBase * (1 + spreadPercent / 100)),
      fonte: cached.fonte,
      atualizadoEm: cached.atualizadoEm,
    };
  }

  const fallbackCny = manualRate / DEFAULT_CNY_PER_USD;
  return {
    cotacaoBase: round2(manualRate),
    spreadPercent,
    cotacaoEfetiva: round2(manualRate * (1 + spreadPercent / 100)),
    cotacaoCnyBase: round2(fallbackCny),
    cotacaoCnyEfetiva: round2(fallbackCny * (1 + spreadPercent / 100)),
    fonte: "manual",
    atualizadoEm: new Date().toISOString(),
  };
}
