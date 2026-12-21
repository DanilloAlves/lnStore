export interface LiveExchangeRate {
  cotacaoBase: number;
  spreadPercent: number;
  cotacaoEfetiva: number;
  fonte: "awesomeapi" | "er-api" | "manual";
  atualizadoEm: string;
}

interface CachedRate {
  cotacaoBase: number;
  fonte: "awesomeapi" | "er-api";
  atualizadoEm: string;
  fetchedAt: number;
}

const RATE_TTL_MS = 15 * 60 * 1000; // 15 minutos

const globalRate = globalThis as unknown as {
  __lnstoreUsdCache?: CachedRate;
};

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fetchFromAwesomeApi(): Promise<{ rate: number; updatedAt: string } | null> {
  try {
    const resp = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      USDBRL?: { ask?: string; bid?: string; create_date?: string };
    };
    const raw = Number(data?.USDBRL?.ask || data?.USDBRL?.bid);
    if (!Number.isFinite(raw) || raw < 1 || raw > 25) return null;
    return {
      rate: round4(raw),
      updatedAt: data.USDBRL?.create_date || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function fetchFromOpenErApi(): Promise<{ rate: number; updatedAt: string } | null> {
  try {
    const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      rates?: { BRL?: number };
      time_last_update_utc?: string;
    };
    const raw = Number(data?.rates?.BRL);
    if (!Number.isFinite(raw) || raw < 1 || raw > 25) return null;
    return {
      rate: round4(raw),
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
    return {
      cotacaoBase: round2(manualRate),
      spreadPercent,
      cotacaoEfetiva: round2(manualRate),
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
      fonte: cached.fonte,
      atualizadoEm: cached.atualizadoEm,
    };
  }

  const awesome = await fetchFromAwesomeApi();
  if (awesome) {
    globalRate.__lnstoreUsdCache = {
      cotacaoBase: awesome.rate,
      fonte: "awesomeapi",
      atualizadoEm: awesome.updatedAt,
      fetchedAt: Date.now(),
    };
    return {
      cotacaoBase: round2(awesome.rate),
      spreadPercent,
      cotacaoEfetiva: round2(awesome.rate * (1 + spreadPercent / 100)),
      fonte: "awesomeapi",
      atualizadoEm: awesome.updatedAt,
    };
  }

  const erApi = await fetchFromOpenErApi();
  if (erApi) {
    globalRate.__lnstoreUsdCache = {
      cotacaoBase: erApi.rate,
      fonte: "er-api",
      atualizadoEm: erApi.updatedAt,
      fetchedAt: Date.now(),
    };
    return {
      cotacaoBase: round2(erApi.rate),
      spreadPercent,
      cotacaoEfetiva: round2(erApi.rate * (1 + spreadPercent / 100)),
      fonte: "er-api",
      atualizadoEm: erApi.updatedAt,
    };
  }

  // Se todas as APIs externas falharem, usa último cache ou valor manual
  if (cached) {
    return {
      cotacaoBase: round2(cached.cotacaoBase),
      spreadPercent,
      cotacaoEfetiva: round2(cached.cotacaoBase * (1 + spreadPercent / 100)),
      fonte: cached.fonte,
      atualizadoEm: cached.atualizadoEm,
    };
  }

  return {
    cotacaoBase: round2(manualRate),
    spreadPercent,
    cotacaoEfetiva: round2(manualRate * (1 + spreadPercent / 100)),
    fonte: "manual",
    atualizadoEm: new Date().toISOString(),
  };
}
