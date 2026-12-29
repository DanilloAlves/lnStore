import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { importAdmitadFeed } from "@/lib/admitad-feed";
import { syncSavedAdmitadFeeds } from "@/lib/admitad-sync";
import {
  getEffectiveStoreRuntime,
  saveManagerSettings,
  type SavedAdmitadFeed,
} from "@/lib/store-settings";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: "import" | "sync_all" | "remove_feed";
      feedId?: string;
      feedUrl?: string;
      rawContent?: string;
      lojaNome?: string;
      categoriaPadrao?: string;
      keyword?: string;
      maxPriceBrl?: number;
      limit?: number;
      substituirMesmaLoja?: boolean;
    };

    if (body.action === "sync_all") {
      const summary = await syncSavedAdmitadFeeds({
        feedId: body.feedId ? String(body.feedId).trim() : undefined,
      });
      revalidatePath("/");
      revalidatePath("/api/produtos");
      const { dhgateAuth: _hidden, ...safeSettings } = summary.settings;
      void _hidden;
      return NextResponse.json({
        ok: true,
        ...summary,
        settings: safeSettings,
        mensagem:
          summary.feedsVerificados === 0
            ? "Nenhum feed Admitad salvo para sincronizar."
            : `Sincronização concluída (${summary.feedsVerificados} feed(s)): ${summary.precosAtualizados} preço(s) atualizado(s), ${summary.novosProdutos} novo(s), ${summary.pausadosSemEstoque} pausado(s).`,
      });
    }

    if (body.action === "remove_feed" && body.feedId) {
      const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
      const filteredFeeds = (runtime.settings.admitadFeeds || []).filter(
        (f) => f.id !== String(body.feedId).trim()
      );
      const saved = await saveManagerSettings({ admitadFeeds: filteredFeeds });
      const { dhgateAuth: _hidden, ...safeSettings } = saved.settings;
      void _hidden;
      return NextResponse.json({
        ok: true,
        settings: safeSettings,
        mensagem: "Feed removido da atualização automática diária.",
      });
    }

    const feedUrl = String(body.feedUrl || "").trim();
    const rawContent = String(body.rawContent || "").trim();
    const lojaNome = String(body.lojaNome || "Admitad").trim();

    if (!feedUrl && !rawContent) {
      return NextResponse.json(
        { error: "Cole a URL do Product Feed XML/CSV da Admitad ou envie o arquivo." },
        { status: 400 }
      );
    }

    const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
    const result = await importAdmitadFeed({
      feedUrl: feedUrl || undefined,
      rawContent: rawContent || undefined,
      lojaNome,
      categoriaPadrao: body.categoriaPadrao,
      keyword: body.keyword,
      maxPriceBrl: body.maxPriceBrl ? Number(body.maxPriceBrl) : undefined,
      limit: body.limit ? Number(body.limit) : 24,
      runtime,
    });

    if (result.itens.length === 0) {
      return NextResponse.json(
        {
          error: `Nenhum produto válido encontrado no feed (${result.totalLidos} lidos, ${result.totalBloqueados} bloqueados pelo filtro de conteúdo). Tente remover o filtro de palavra-chave ou aumentar o preço máximo.`,
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const existing = runtime.settings.customSupplierProducts || [];
    const baseList = body.substituirMesmaLoja
      ? existing.filter(
          (p) =>
            !(
              p.fonte === "admitad" &&
              (p.fornecedorLabel || "").toLowerCase() === lojaNome.toLowerCase()
            )
        )
      : existing;

    const incomingMap = new Map(result.itens.map((it) => [it.id, it]));
    const updatedBase = baseList.map((p) => {
      const fresh = incomingMap.get(p.id);
      if (!fresh) return p;
      incomingMap.delete(p.id);
      const changed = Math.abs(fresh.custoOriginal - p.custoOriginal) >= 0.01;
      return {
        ...p,
        custoMoeda: fresh.custoMoeda,
        custoOriginal: fresh.custoOriginal,
        precoAnterior: changed ? p.custoOriginal : p.precoAnterior,
        ultimaVerificacaoPreco: nowIso,
        ultimoStatusPreco: changed ? ("atualizado" as const) : ("ok" as const),
        ativo: true,
      };
    });
    const novos = Array.from(incomingMap.values()).map((it) => ({
      ...it,
      ultimaVerificacaoPreco: nowIso,
      ultimoStatusPreco: "ok" as const,
    }));
    const mergedProducts = [...novos, ...updatedBase].slice(0, 200);

    // Se importou por URL, salva automaticamente para re-sincronização diária pelo Cron!
    let nextFeeds: SavedAdmitadFeed[] = [...(runtime.settings.admitadFeeds || [])];
    if (feedUrl.startsWith("http")) {
      const existingIdx = nextFeeds.findIndex(
        (f) => f.feedUrl.trim() === feedUrl || f.lojaNome.toLowerCase() === lojaNome.toLowerCase()
      );
      const entry: SavedAdmitadFeed = {
        id:
          existingIdx >= 0
            ? nextFeeds[existingIdx].id
            : `feed-${Date.now().toString(36)}`,
        lojaNome,
        feedUrl,
        keyword: body.keyword ? String(body.keyword).trim() : undefined,
        maxPriceBrl: body.maxPriceBrl ? Number(body.maxPriceBrl) : undefined,
        limit: body.limit ? Number(body.limit) : 24,
        ativo: true,
        lastSyncAt: nowIso,
        lastSyncCount: result.itens.length,
        lastSyncUpdated: 0,
        lastSyncError: undefined,
      };
      if (existingIdx >= 0) nextFeeds[existingIdx] = entry;
      else nextFeeds = [entry, ...nextFeeds].slice(0, 12);
    }

    const saved = await saveManagerSettings({
      customSupplierProducts: mergedProducts,
      admitadFeeds: nextFeeds,
      enableAdmitadCatalog: true,
    });
    revalidatePath("/");
    revalidatePath("/api/produtos");

    const { dhgateAuth: _hidden, ...safeSettings } = saved.settings;
    void _hidden;

    return NextResponse.json({
      ok: true,
      importados: novos.length,
      totalLidos: result.totalLidos,
      totalBloqueados: result.totalBloqueados,
      formato: result.formato,
      settings: safeSettings,
      storageBackend: saved.storageBackend,
      mensagem: `${novos.length} novos produtos da ${lojaNome} (Admitad ${result.formato.toUpperCase()}) publicados!${
        feedUrl.startsWith("http")
          ? " URL salva para atualização automática diária de preços e estoque às 07h."
          : ""
      }`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao importar Product Feed da Admitad.",
      },
      { status: 500 }
    );
  }
}
