"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Star,
  Truck,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import type { CatalogSource, Product, PublicPaymentOptions } from "@/lib/types";
import { formatarBRL } from "@/lib/validators";

interface StorefrontClientProps {
  initialProducts: Product[];
  initialFonte: CatalogSource;
  initialFontesAtivas?: CatalogSource[];
  initialCjConfigurada: boolean;
  initialAviso?: string;
  paymentOptions: PublicPaymentOptions;
}

const SOURCE_LABELS: Record<CatalogSource, string> = {
  shopee: "Shopee Brasil",
  aliexpress: "AliExpress",
  admitad: "Admitad",
  cj: "CJ Dropshipping",
  banggood: "Banggood",
  "1688": "Alibaba / 1688",
  demo: "Vitrine em Curadoria",
};

export function StorefrontClient({
  initialProducts,
  initialFonte,
  initialFontesAtivas = [],
  initialCjConfigurada,
  initialAviso,
  paymentOptions,
}: StorefrontClientProps) {
  const { addItem } = useCart();

  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [fonte, setFonte] = useState<CatalogSource>(initialFonte);
  const [aviso, setAviso] = useState<string | undefined>(initialAviso);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todas");
  const [sortBy, setSortBy] = useState("destaques");
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(
    initialFontesAtivas.some((f) => f !== "demo")
  );

  const hasLiveApi = initialFontesAtivas.some((f) => f !== "demo");

  const categorias = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.categoria)));
    return ["Todas", ...unique];
  }, [products]);

  // Se houver API real ativa, busca dinamicamente quando alterar busca/filtro/ordenação
  useEffect(() => {
    if (!hasLiveApi) return;
    const isInitialDefault =
      searchTerm.trim() === "" &&
      selectedCategory === "Todas" &&
      sortBy === "destaques";
    if (isInitialDefault && page === 1) return;

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (searchTerm.trim()) params.set("q", searchTerm.trim());
        if (selectedCategory !== "Todas") params.set("categoria", selectedCategory);
        params.set("sort", sortBy);
        params.set("page", "1");
        params.set("size", "24");
        const resp = await fetch(`/api/produtos?${params.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          const fetched: Product[] = data.produtos || [];
          setProducts(fetched);
          setPage(1);
          setHasMore(fetched.length >= 12);
          setFonte(data.fonte || "demo");
          setAviso(data.aviso);
        }
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, selectedCategory, sortBy, hasLiveApi]);

  const handleLoadMore = async () => {
    if (!hasLiveApi || loadingMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set("q", searchTerm.trim());
      if (selectedCategory !== "Todas") params.set("categoria", selectedCategory);
      params.set("sort", sortBy);
      params.set("page", String(nextPage));
      params.set("size", "24");
      const resp = await fetch(`/api/produtos?${params.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        const incoming: Product[] = data.produtos || [];
        let addedCount = 0;
        setProducts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const fresh = incoming.filter((p) => !existingIds.has(p.id));
          addedCount = fresh.length;
          return [...prev, ...fresh];
        });
        setPage(nextPage);
        if (incoming.length === 0 || addedCount === 0) {
          setHasMore(false);
        }
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const displayedProducts = useMemo(() => {
    if (hasLiveApi) return products;

    let list = [...initialProducts];
    if (selectedCategory !== "Todas") {
      list = list.filter((p) => p.categoria === selectedCategory);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (p) =>
          p.titulo.toLowerCase().includes(q) ||
          p.descricaoCurta.toLowerCase().includes(q) ||
          p.categoria.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }
    if (sortBy === "menor-preco") {
      list.sort((a, b) => a.precoBrl - b.precoBrl);
    } else if (sortBy === "maior-preco") {
      list.sort((a, b) => b.precoBrl - a.precoBrl);
    } else if (sortBy === "avaliacao") {
      list.sort((a, b) => b.avaliacao - a.avaliacao);
    }
    return list;
  }, [initialProducts, products, selectedCategory, searchTerm, sortBy, hasLiveApi]);

  const handleQuickAdd = (product: Product) => {
    const defaultVar = product.variantes[0];
    addItem({
      productId: product.id,
      pid: product.pid,
      vid: defaultVar?.vid || product.pid,
      sku: defaultVar?.sku || product.sku,
      titulo: product.titulo,
      varianteNome: defaultVar?.nome || "Padrão",
      imagem: defaultVar?.imagem || product.imagemPrincipal,
      precoBrl: defaultVar?.precoBrl || product.precoBrl,
      precoUsd: defaultVar?.precoUsd || product.precoUsd,
      quantidade: 1,
      fonte: product.fonte,
    });
  };

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white">
        <div
          className="pointer-events-none absolute -top-24 right-0 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-18">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Curadoria de Ofertas • Shopee, AliExpress, Alibaba &amp; Banggood
              </span>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl leading-[1.12]">
                Achados úteis e selecionados com o{" "}
                <span className="text-emerald-400">melhor preço real</span>.
              </h1>
              <p className="mt-4 max-w-xl text-sm sm:text-base text-slate-300 leading-relaxed">
                Reunimos os melhores achados para carro, casa, cozinha e garagem direto da{" "}
                <strong>Shopee Brasil, AliExpress, Alibaba e Banggood</strong> — sem preços
                inflados, com compra segura e rastreio completo.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#vitrine"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                >
                  Explorar Vitrine
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  href="/rastreio"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                >
                  Rastrear meu Pedido
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <ShieldCheck className="h-6 w-6 text-emerald-400" />
                  <p className="mt-3 text-sm font-bold">Preço Competitivo</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Ofertas selecionadas direto da Shopee, AliExpress, Alibaba e Banggood.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <Truck className="h-6 w-6 text-emerald-400" />
                  <p className="mt-3 text-sm font-bold">Entrega Rastreada</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Acompanhe do envio até a entrega na sua casa com transparência.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <QrCode className="h-6 w-6 text-emerald-400" />
                  <p className="mt-3 text-sm font-bold">Pix ou Cartão até {paymentOptions.maxInstallments}x</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Checkout seguro via Pix, Mercado Pago ou oferta direta na loja parceira.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <PackageCheck className="h-6 w-6 text-emerald-400" />
                  <p className="mt-3 text-sm font-bold">Curadoria Real</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Apenas produtos úteis e bem avaliados — zero anúncios duvidosos.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vitrine */}
      <section id="vitrine" className="mx-auto max-w-6xl px-4 pt-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-950">
              Vitrine em Destaque
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Escolha a variante ideal, calcule o frete pelo CEP e finalize em menos de 1 minuto.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(initialFontesAtivas.length > 0 ? initialFontesAtivas : [fonte]).map((src) => (
              <span
                key={src}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  src !== "demo"
                    ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                    : "bg-slate-200/80 text-slate-700"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    src !== "demo" ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {src !== "demo" ? `Integrado: ${SOURCE_LABELS[src]}` : SOURCE_LABELS[src]}
              </span>
            ))}
          </div>
        </div>

        {aviso && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
            {aviso}
          </div>
        )}

        {/* Controles de busca, categoria e ordenação */}
        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar produto, categoria ou SKU (ex.: suporte, lavadora, organizador)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-slate-500 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Ordenar produtos"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none"
              >
                <option value="destaques">Mais relevantes</option>
                <option value="menor-preco">Menor preço</option>
                <option value="maior-preco">Maior preço</option>
                <option value="avaliacao">Melhor avaliação</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {categorias.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
            {loading && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-500">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Atualizando catálogo CJ...
              </span>
            )}
          </div>
        </div>

        {/* Grade de produtos */}
        {displayedProducts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            {searchTerm.trim() || selectedCategory !== "Todas" ? (
              <>
                <p className="text-base font-bold text-slate-900">
                  Nenhum produto encontrado para &ldquo;{searchTerm || selectedCategory}&rdquo;
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Tente limpar os filtros ou buscar por outro termo.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedCategory("Todas");
                  }}
                  className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Limpar filtros
                </button>
              </>
            ) : (
              <>
                <p className="text-base font-bold text-slate-900">
                  Novas ofertas sendo selecionadas!
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  Nossa vitrine exibe apenas produtos reais verificados pela nossa curadoria. Em
                  instantes novos achados da Shopee, AliExpress, Alibaba e Banggood estarão
                  disponíveis aqui.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {displayedProducts.map((product) => {
              const descontoPercent = Math.round(
                ((product.precoOriginalBrl - product.precoBrl) / product.precoOriginalBrl) * 100
              );

              return (
                <article
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/5"
                >
                  <Link
                    href={`/produto/${encodeURIComponent(product.id)}`}
                    className="relative block aspect-[4/3] overflow-hidden bg-slate-100"
                  >
                    <img
                      src={product.imagemPrincipal}
                      alt={product.titulo}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    {product.badge && (
                      <span className="absolute left-3 top-3 rounded-full bg-slate-900/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
                        {product.badge}
                      </span>
                    )}
                    {descontoPercent > 5 && (
                      <span className="absolute right-3 top-3 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950">
                        -{descontoPercent}%
                      </span>
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        {product.categoria}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {product.avaliacao.toFixed(1)}
                        <span className="text-slate-400">({product.totalAvaliacoes})</span>
                      </span>
                    </div>

                    <Link
                      href={`/produto/${encodeURIComponent(product.id)}`}
                      className="mt-2 line-clamp-2 text-base font-bold text-slate-950 leading-snug hover:text-emerald-700"
                    >
                      {product.titulo}
                    </Link>

                    <p className="mt-2 line-clamp-2 flex-1 text-xs text-slate-600 leading-relaxed">
                      {product.descricaoCurta}
                    </p>

                    <div className="mt-4 border-t border-slate-100 pt-3.5">
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-extrabold tracking-tight text-slate-950">
                          {formatarBRL(product.precoBrl)}
                        </span>
                        <span className="text-xs text-slate-400 line-through">
                          {formatarBRL(product.precoOriginalBrl)}
                        </span>
                      </div>
                      {product.modoAfiliado && product.linkAfiliado ? (
                        <p className="mt-1 text-[11px] font-semibold text-orange-700">
                          Melhor preço verificado • Oferta direta na {product.fornecedorNome || "loja parceira"}
                        </p>
                      ) : (
                        <>
                          <p className="mt-1 text-[11px] font-medium text-emerald-700">
                            No Pix{paymentOptions.pixDiscountPercent > 0 ? ` (${paymentOptions.pixDiscountPercent}% OFF)` : ""} • Impostos inclusos
                          </p>
                          {paymentOptions.creditCardEnabled && (
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                              <CreditCard className="h-3 w-3 shrink-0 text-sky-600" />
                              ou até {paymentOptions.maxInstallments}x de{" "}
                              {formatarBRL(product.precoBrl / paymentOptions.maxInstallments)} no cartão
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {product.modoAfiliado && product.linkAfiliado ? (
                        <a
                          href={product.linkAfiliado}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-orange-700"
                        >
                          Ir à Oferta
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(product)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-600 cursor-pointer"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          Adicionar
                        </button>
                      )}
                      <Link
                        href={`/produto/${encodeURIComponent(product.id)}`}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                      >
                        Ver Detalhes
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Paginação: Carregar mais produtos */}
        {hasLiveApi && displayedProducts.length > 0 && (
          <div className="mt-10 flex flex-col items-center gap-2">
            <p className="text-xs text-slate-500">
              Exibindo <strong>{displayedProducts.length}</strong> produtos na vitrine
            </p>
            {hasMore && (
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow-xs transition hover:border-slate-900 hover:bg-slate-900 hover:text-white disabled:opacity-60 cursor-pointer"
              >
                {loadingMore ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Carregando mais produtos...
                  </>
                ) : (
                  <>
                    Carregar Mais Produtos
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl px-4 pt-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-xs">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Transparência total
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-950">
              Como funciona sua compra na LNStore
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Selecionamos ofertas reais da Shopee Brasil, AliExpress, Alibaba e Banggood com
              transparência total de preços e suporte humanizado pelo WhatsApp.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-5 border border-slate-100">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                1
              </span>
              <h3 className="mt-3 text-base font-bold text-slate-900">
                Escolha sua oferta verificada
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Navegue por categorias selecionadas sem anúncios falsos — ofertas com preço real da
                Shopee/AliExpress ou itens exclusivos da LNStore.
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-5 border border-slate-100">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                2
              </span>
              <h3 className="mt-3 text-base font-bold text-slate-900">
                Compre com segurança
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Finalize direto na oferta parceira com proteção ao comprador ou pague aqui via Pix
                ou Cartão de Crédito parcelado pelo Mercado Pago.
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-5 border border-slate-100">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold text-white">
                3
              </span>
              <h3 className="mt-3 text-base font-bold text-slate-900">
                Rastreie cada etapa até sua casa
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Você recebe o código de rastreio internacional e acompanha todo o trajeto direto na
                nossa página de rastreamento.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-emerald-50 border border-emerald-100 px-5 py-4">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-emerald-950">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>
                Já tem um código de pedido? Teste agora nossa consulta integrada de rastreio.
              </span>
            </div>
            <Link
              href="/rastreio"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              Ir para Rastreio
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
