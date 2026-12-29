import { importAdmitadFeed } from "./admitad-feed";
import {
  getEffectiveStoreRuntime,
  saveManagerSettings,
  type CustomSupplierProduct,
  type ManagerSettings,
  type SavedAdmitadFeed,
} from "./store-settings";

export interface AdmitadFeedsSyncSummary {
  feedsVerificados: number;
  precosAtualizados: number;
  novosProdutos: number;
  pausadosSemEstoque: number;
  erros: number;
  executadoEm: string;
  settings: ManagerSettings;
}

/**
 * Re-baixa todos os Product Feeds XML/CSV salvos da Admitad (Geekbuying, Alibaba, AliExpress, etc.),
 * atualiza preços alterados, inclui produtos novos e pausa itens que saíram de estoque do feed.
 * Imune a bloqueio anti-bot porque lê diretamente o feed oficial de exportação da Admitad.
 */
export async function syncSavedAdmitadFeeds(options?: {
  feedId?: string;
}): Promise<AdmitadFeedsSyncSummary> {
  const nowIso = new Date().toISOString();
  const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
  const savedFeeds = runtime.settings.admitadFeeds || [];

  const targetFeeds = savedFeeds.filter((f) => {
    if (!f.feedUrl.startsWith("http")) return false;
    if (options?.feedId) return f.id === options.feedId;
    return f.ativo !== false;
  });

  if (targetFeeds.length === 0) {
    return {
      feedsVerificados: 0,
      precosAtualizados: 0,
      novosProdutos: 0,
      pausadosSemEstoque: 0,
      erros: 0,
      executadoEm: nowIso,
      settings: runtime.settings,
    };
  }

  let currentProducts: CustomSupplierProduct[] = [
    ...(runtime.settings.customSupplierProducts || []),
  ];
  const updatedFeedsMap = new Map<string, SavedAdmitadFeed>(
    savedFeeds.map((f) => [f.id, { ...f }])
  );

  let precosAtualizados = 0;
  let novosProdutos = 0;
  let pausadosSemEstoque = 0;
  let erros = 0;

  for (const feed of targetFeeds) {
    try {
      const res = await importAdmitadFeed({
        feedUrl: feed.feedUrl,
        lojaNome: feed.lojaNome,
        keyword: feed.keyword,
        maxPriceBrl: feed.maxPriceBrl,
        limit: feed.limit || 24,
        runtime,
      });

      const incomingById = new Map<string, CustomSupplierProduct>();
      for (const item of res.itens) {
        incomingById.set(item.id, item);
      }

      const lojaLower = feed.lojaNome.trim().toLowerCase();
      let feedPriceChanges = 0;

      // 1. Atualiza preços existentes e pausa itens da mesma loja que saíram do feed
      currentProducts = currentProducts.map((existing) => {
        if (existing.fonte !== "admitad") return existing;
        const sameStore = (existing.fornecedorLabel || "").trim().toLowerCase() === lojaLower;
        const fresh = incomingById.get(existing.id);

        if (fresh) {
          incomingById.delete(existing.id);
          const priceChanged =
            Math.abs(fresh.custoOriginal - existing.custoOriginal) >= 0.01 ||
            fresh.custoMoeda !== existing.custoMoeda;

          if (priceChanged) {
            precosAtualizados++;
            feedPriceChanges++;
          }

          return {
            ...existing,
            titulo: fresh.titulo || existing.titulo,
            imagem: fresh.imagem || existing.imagem,
            fornecedorUrl: fresh.fornecedorUrl || existing.fornecedorUrl,
            custoMoeda: fresh.custoMoeda,
            custoOriginal: fresh.custoOriginal,
            precoAnterior: priceChanged ? existing.custoOriginal : existing.precoAnterior,
            ultimaVerificacaoPreco: nowIso,
            ultimoStatusPreco: priceChanged ? "atualizado" : "ok",
            ultimoErroPreco: undefined,
            ativo: true,
          };
        }

        // Item antigo dessa mesma loja/feed não apareceu mais no feed -> pausa sem apagar
        if (sameStore && existing.id.startsWith("adm-") && existing.ativo !== false) {
          pausadosSemEstoque++;
          return {
            ...existing,
            ativo: false,
            ultimaVerificacaoPreco: nowIso,
            ultimoErroPreco: "Indisponível no feed diário da Admitad (pausado automaticamente).",
          };
        }

        return existing;
      });

      // 2. Insere novos itens encontrados no feed
      const freshNewItems = Array.from(incomingById.values()).map((it) => ({
        ...it,
        ultimaVerificacaoPreco: nowIso,
        ultimoStatusPreco: "ok" as const,
      }));
      if (freshNewItems.length > 0) {
        novosProdutos += freshNewItems.length;
        currentProducts = [...freshNewItems, ...currentProducts].slice(0, 200);
      }

      updatedFeedsMap.set(feed.id, {
        ...feed,
        lastSyncAt: nowIso,
        lastSyncCount: res.itens.length,
        lastSyncUpdated: feedPriceChanges,
        lastSyncError: undefined,
      });
    } catch (err) {
      erros++;
      updatedFeedsMap.set(feed.id, {
        ...feed,
        lastSyncAt: nowIso,
        lastSyncError:
          err instanceof Error ? err.message.slice(0, 180) : "Erro ao baixar feed da Admitad.",
      });
    }
  }

  const saved = await saveManagerSettings({
    customSupplierProducts: currentProducts,
    admitadFeeds: Array.from(updatedFeedsMap.values()),
    lastPriceSyncAt: nowIso,
  });

  return {
    feedsVerificados: targetFeeds.length,
    precosAtualizados,
    novosProdutos,
    pausadosSemEstoque,
    erros,
    executadoEm: nowIso,
    settings: saved.settings,
  };
}
