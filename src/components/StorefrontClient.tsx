"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarHeart,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Filter,
  Globe,
  Instagram,
  MapPin,
  MessageCircle,
  PackageCheck,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Truck,
  X,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { STORE_CATEGORIES } from "@/lib/categories";
import {
  matchesDeliveryFilter,
  type DeliveryFilterKey,
} from "@/lib/shipping-meta";
import type { CatalogSource, Product, PublicPaymentOptions } from "@/lib/types";
import { criarLinkWhatsAppStudio, formatarBRL } from "@/lib/validators";

interface StorefrontClientProps {
  initialProducts: Product[];
  initialFonte: CatalogSource;
  initialFontesAtivas?: CatalogSource[];
  initialCjConfigurada: boolean;
  initialAviso?: string;
  paymentOptions: PublicPaymentOptions;
}

const STUDIO_SERVICES = [
  "Limpeza de Pele",
  "Unha em Gel",
  "Design de Sobrancelhas",
  "Manicure e Pedicure",
  "Extensão de Cílios",
  "Dermaplaning",
  "Ventosa",
  "Massagem Relaxante",
  "Spa dos Pés",
  "Remoção de Sinais",
];

export function StorefrontClient({
  initialProducts,
  initialFontesAtivas = [],
  paymentOptions,
}: StorefrontClientProps) {
  const { addItem } = useCart();

  const initialCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of initialProducts) {
      counts[p.categoria] = (counts[p.categoria] || 0) + 1;
    }
    return counts;
  }, [initialProducts]);

  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [categoryCounts, setCategoryCounts] =
    useState<Record<string, number>>(initialCategoryCounts);
  const [totalCatalogCount, setTotalCatalogCount] = useState<number>(
    initialProducts.length
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todas");
  const [selectedOrigin, setSelectedOrigin] = useState<"todos" | "nacional" | "internacional">("todos");
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryFilterKey>("todos");
  const [sortBy, setSortBy] = useState("destaques");
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(
    initialFontesAtivas.some((f) => f !== "demo")
  );
  const hasInteractedRef = useRef(false);

  const hasLiveApi = initialFontesAtivas.some((f) => f !== "demo");

  const categorias = useMemo(() => {
    const presetNames = STORE_CATEGORIES.map((c) => c.nomePt);
    const dynamicNames = Object.keys(categoryCounts);
    const merged = Array.from(new Set([...dynamicNames, ...presetNames])).sort(
      (a, b) => {
        if (a === "Variedades & Ofertas") return 1;
        if (b === "Variedades & Ofertas") return -1;
        const countDiff = (categoryCounts[b] ?? 0) - (categoryCounts[a] ?? 0);
        if (countDiff !== 0) return countDiff;
        return a.localeCompare(b, "pt-BR");
      }
    );
    return ["Todas", ...merged];
  }, [categoryCounts]);

  const handleSearchChange = (value: string) => {
    hasInteractedRef.current = true;
    setSearchTerm(value);
  };

  const handleCategoryChange = (category: string) => {
    hasInteractedRef.current = true;
    setSelectedCategory(category);
  };

  const handleSortChange = (sort: string) => {
    hasInteractedRef.current = true;
    setSortBy(sort);
  };

  const handleOriginChange = (origin: "todos" | "nacional" | "internacional") => {
    hasInteractedRef.current = true;
    setSelectedOrigin(origin);
  };

  const handleDeliveryChange = (delivery: DeliveryFilterKey) => {
    hasInteractedRef.current = true;
    setSelectedDelivery(delivery);
  };

  const handleClearFilters = () => {
    hasInteractedRef.current = true;
    setSearchTerm("");
    setSelectedCategory("Todas");
    setSelectedOrigin("todos");
    setSelectedDelivery("todos");
    setSortBy("destaques");
  };

  const hasActiveFilters =
    selectedCategory !== "Todas" ||
    searchTerm.trim() !== "" ||
    selectedOrigin !== "todos" ||
    selectedDelivery !== "todos";

  // Se houver API real ativa, busca dinamicamente quando alterar busca/filtro/ordenação
  useEffect(() => {
    if (!hasLiveApi) return;
    if (!hasInteractedRef.current) return;

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (searchTerm.trim()) params.set("q", searchTerm.trim());
        if (selectedCategory !== "Todas") params.set("categoria", selectedCategory);
        if (selectedOrigin !== "todos") params.set("origem", selectedOrigin);
        if (selectedDelivery !== "todos") params.set("prazo", selectedDelivery);
        params.set("sort", sortBy);
        params.set("page", "1");
        params.set("size", "48");
        const resp = await fetch(`/api/produtos?${params.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          const fetched: Product[] = data.produtos || [];
          setProducts(fetched);
          setPage(1);
          setHasMore(fetched.length >= 4);
          if (
            selectedCategory === "Todas" &&
            searchTerm.trim() === "" &&
            selectedOrigin === "todos" &&
            selectedDelivery === "todos" &&
            data.categoriaContagens &&
            typeof data.categoriaContagens === "object" &&
            Object.keys(data.categoriaContagens).length > 0
          ) {
            setCategoryCounts(data.categoriaContagens);
            if (typeof data.totalCatalogo === "number") {
              setTotalCatalogCount(data.totalCatalogo);
            }
          }
        }
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm, selectedCategory, selectedOrigin, selectedDelivery, sortBy, hasLiveApi]);

  const handleLoadMore = async () => {
    if (!hasLiveApi || loadingMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set("q", searchTerm.trim());
      if (selectedCategory !== "Todas") params.set("categoria", selectedCategory);
      if (selectedOrigin !== "todos") params.set("origem", selectedOrigin);
      if (selectedDelivery !== "todos") params.set("prazo", selectedDelivery);
      params.set("sort", sortBy);
      params.set("page", String(nextPage));
      params.set("size", "48");
      const resp = await fetch(`/api/produtos?${params.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        const incoming: Product[] = data.produtos || [];
        const existingIds = new Set(products.map((p) => p.id));
        const fresh = incoming.filter((p) => !existingIds.has(p.id));
        if (fresh.length > 0) {
          setProducts((prev) => {
            const prevIds = new Set(prev.map((p) => p.id));
            return [...prev, ...fresh.filter((p) => !prevIds.has(p.id))];
          });
        }
        setPage(nextPage);
        if (incoming.length === 0) {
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
    if (selectedOrigin !== "todos") {
      list = list.filter((p) => p.origemEnvio === selectedOrigin);
    }
    if (selectedDelivery !== "todos") {
      list = list.filter((p) => matchesDeliveryFilter(p, selectedDelivery));
    }
    if (searchTerm.trim()) {
      const norm = (s: string) =>
        s
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const tokens = norm(searchTerm).split(" ").filter((t) => t.length >= 2);
      if (tokens.length > 0) {
        list = list.filter((p) => {
          const hay = norm(
            `${p.titulo} ${p.descricaoCurta} ${p.categoria} ${p.sku} ${p.fornecedorNome || ""}`
          );
          return tokens.every((t) => hay.includes(t));
        });
      }
    }
    if (sortBy === "menor-preco") {
      list.sort((a, b) => a.precoBrl - b.precoBrl);
    } else if (sortBy === "maior-preco") {
      list.sort((a, b) => b.precoBrl - a.precoBrl);
    } else if (sortBy === "avaliacao") {
      list.sort((a, b) => b.avaliacao - a.avaliacao);
    } else if (sortBy === "entrega-rapida") {
      list.sort((a, b) => (a.prazoMaxDias ?? 25) - (b.prazoMaxDias ?? 25));
    }
    return list;
  }, [
    initialProducts,
    products,
    selectedCategory,
    selectedOrigin,
    selectedDelivery,
    searchTerm,
    sortBy,
    hasLiveApi,
  ]);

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

  const whatsAgendamento = criarLinkWhatsAppStudio(
    "Olá Laura! Vim pelo site da LNStore e gostaria de agendar um horário para um procedimento no Studio Laura Nascimento."
  );

  return (
    <main>
      {/* Hero Editorial — Studio Laura Nascimento */}
      <section className="relative overflow-hidden border-b border-[#ead6ca] bg-gradient-to-br from-[#f8e7dd] via-[#fdf5f0] to-[#f1d5c5]">
        <div
          className="pointer-events-none absolute -top-28 -right-24 h-96 w-96 rounded-full bg-[#d4a36e]/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-20 h-80 w-80 rounded-full bg-[#e6b9a2]/25 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#d9b28a] bg-white/80 px-3.5 py-1 text-xs font-bold text-[#8c5a2b] shadow-2xs backdrop-blur">
                <Sparkles className="h-3.5 w-3.5 text-[#b57e48]" />
                Studio Laura Nascimento • Curadoria Oficial
              </span>

              <h1 className="font-serif-brand mt-4 text-3xl font-bold tracking-tight text-[#3b2117] sm:text-5xl leading-[1.12]">
                Beleza, autoestima e achados selecionados{" "}
                <span className="italic text-[#a6723e]">em um só lugar</span>.
              </h1>

              <p className="mt-4 max-w-xl text-sm sm:text-base text-[#6e4b3c] leading-relaxed">
                Com o olhar e o cuidado da gestora{" "}
                <strong className="text-[#3b2117]">Laura Nascimento</strong>, selecionamos
                produtos de beleza, autocuidado, bem-estar e casa com{" "}
                <strong className="text-[#3b2117]">qualidade e excelente custo-benefício</strong>{" "}
                — sem preços inflados, com compra segura e atendimento próximo.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#vitrine"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#3b2117] px-5 py-3 text-sm font-bold text-[#fdf8f5] shadow-lg shadow-[#3b2117]/15 transition hover:bg-[#543022]"
                >
                  Explorar Vitrine
                  <ArrowRight className="h-4 w-4 text-[#e7be8a]" />
                </a>
                <a
                  href="#sobre-laura"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#d9b28a] bg-white/85 px-5 py-3 text-sm font-bold text-[#3b2117] transition hover:bg-[#f6e4da]"
                >
                  <CalendarHeart className="h-4 w-4 text-[#b57e48]" />
                  Serviços do Studio
                </a>
                <Link
                  href="/rastreio"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#6e4b3c] underline decoration-[#d4a36e] underline-offset-4 transition hover:text-[#3b2117]"
                >
                  Rastrear Pedido
                </Link>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#7d5847]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#b57e48]" />
                  Seu cuidado em boas mãos
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#b57e48]" />
                  Pix ou Cartão em até {paymentOptions.maxInstallments}x
                </span>
              </div>
            </div>

            {/* Retrato Editorial da Gestora + Logo */}
            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-[310px] rounded-[2rem] border border-[#dfbfb0] bg-white/90 p-3.5 shadow-xl shadow-[#3b2117]/10 backdrop-blur">
                <div className="relative overflow-hidden rounded-[1.5rem] border border-[#ead6ca] bg-[#f4ded0]">
                  <img
                    src="/images/brand/laura-gestora.jpg"
                    alt="Laura Nascimento — Gestora do Studio Laura Nascimento e LNStore"
                    className="aspect-[7/10] w-full object-cover object-top"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#3b2117]/75 via-[#3b2117]/20 to-transparent" />
                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <p className="font-serif-brand text-base font-bold leading-tight">
                      Laura Nascimento
                    </p>
                    <p className="text-[11px] font-medium text-[#f5dec9]">
                      Gestora &amp; Curadora • Studio LN
                    </p>
                  </div>
                </div>

                {/* Selo flutuante da Logo Oficial */}
                <div className="absolute -top-4 -right-4 h-16 w-16 overflow-hidden rounded-full border-2 border-[#d4a36e] bg-[#fdf8f5] shadow-lg shadow-[#3b2117]/15">
                  <img
                    src="/images/brand/logo-ln.jpg"
                    alt="Logo oficial Studio Laura Nascimento"
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 px-1">
                  <a
                    href="https://instagram.com/lauranascimento58"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6e4b3c] hover:text-[#3b2117]"
                  >
                    <Instagram className="h-3.5 w-3.5 text-[#b57e48]" />
                    @lauranascimento58
                  </a>
                  <a
                    href={whatsAgendamento}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#b8824b] to-[#986432] px-3 py-1 text-[11px] font-bold text-white shadow-xs transition hover:brightness-105"
                  >
                    <MessageCircle className="h-3 w-3" />
                    Agendar
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Faixa de Diferenciais */}
      <section className="mx-auto max-w-6xl px-4 pt-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#ead6ca] bg-white p-4 shadow-2xs">
            <ShieldCheck className="h-5 w-5 text-[#b57e48]" />
            <p className="mt-2.5 text-sm font-bold text-[#3b2117]">Preço Competitivo</p>
            <p className="mt-1 text-xs text-[#6e4b3c]">
              Ofertas selecionadas a dedo com excelente custo-benefício e qualidade comprovada.
            </p>
          </div>
          <div className="rounded-2xl border border-[#ead6ca] bg-white p-4 shadow-2xs">
            <Truck className="h-5 w-5 text-[#b57e48]" />
            <p className="mt-2.5 text-sm font-bold text-[#3b2117]">Entrega Rastreada</p>
            <p className="mt-1 text-xs text-[#6e4b3c]">
              Acompanhe do envio até a entrega na sua casa com transparência.
            </p>
          </div>
          <div className="rounded-2xl border border-[#ead6ca] bg-white p-4 shadow-2xs">
            <QrCode className="h-5 w-5 text-[#b57e48]" />
            <p className="mt-2.5 text-sm font-bold text-[#3b2117]">
              Pix ou Cartão até {paymentOptions.maxInstallments}x
            </p>
            <p className="mt-1 text-xs text-[#6e4b3c]">
              Pagamento seguro via Pix, Cartão de Crédito ou oferta verificada.
            </p>
          </div>
          <div className="rounded-2xl border border-[#ead6ca] bg-white p-4 shadow-2xs">
            <PackageCheck className="h-5 w-5 text-[#b57e48]" />
            <p className="mt-2.5 text-sm font-bold text-[#3b2117]">Curadoria Real</p>
            <p className="mt-1 text-xs text-[#6e4b3c]">
              Produtos úteis, bem avaliados e selecionados a dedo pela nossa equipe.
            </p>
          </div>
        </div>
      </section>

      {/* Vitrine */}
      <section id="vitrine" className="mx-auto max-w-6xl px-4 pt-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a6723e]">
              Seleção Especial LNStore
            </span>
            <h2 className="font-serif-brand mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#3b2117]">
              Vitrine em Destaque
            </h2>
            <p className="mt-1 text-sm text-[#6e4b3c]">
              Confira nossos achados verificados de beleza, bem-estar e utilidades para o seu dia a dia.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#d9b28a] bg-[#faf0ea] px-3 py-1 text-xs font-bold text-[#3b2117]">
              <span className="h-2 w-2 rounded-full bg-[#b57e48]" />
              {displayedProducts.length > 0 ? "Curadoria Oficial LNStore" : "Vitrine em Curadoria"}
            </span>
          </div>
        </div>

        {/* Controles de busca, categoria e ordenação */}
        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-[#ead6ca] bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9c7866]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Buscar qualquer produto em todas as lojas (ex.: skincare, vestido, fone, garrafa térmica)..."
                className="w-full rounded-xl border border-[#ead6ca] bg-[#fdf8f5] py-2.5 pl-10 pr-4 text-sm text-[#3b2117] placeholder:text-[#9c7866] focus:border-[#b57e48] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Filter className="h-4 w-4 text-[#8c634f] shrink-0" />
                <select
                  value={selectedCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  aria-label="Filtrar por categoria"
                  className="rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3 py-2.5 text-sm font-medium text-[#3b2117] focus:border-[#b57e48] focus:bg-white focus:outline-none"
                >
                  {categorias.map((cat) => {
                    const count =
                      cat === "Todas"
                        ? totalCatalogCount
                        : categoryCounts[cat] ?? 0;
                    return (
                      <option key={cat} value={cat}>
                        {cat === "Todas"
                          ? `Todas as categorias (${count})`
                          : count > 0
                            ? `${cat} (${count})`
                            : cat}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-4 w-4 text-[#8c634f] shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value)}
                  aria-label="Ordenar produtos"
                  className="rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3 py-2.5 text-sm font-medium text-[#3b2117] focus:border-[#b57e48] focus:bg-white focus:outline-none"
                >
                  <option value="destaques">Melhores ofertas</option>
                  <option value="menor-preco">Menor preço</option>
                  <option value="entrega-rapida">Entrega mais rápida</option>
                  <option value="maior-preco">Maior preço</option>
                  <option value="avaliacao">Melhor avaliação</option>
                </select>
              </div>
            </div>
          </div>

          {/* Filtros de Origem (Nacional / Internacional) e Prazo de Entrega */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#f2e2d8] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-[#8c634f]">
                Origem:
              </span>
              {(
                [
                  { id: "todos" as const, label: "Todos", icon: null },
                  { id: "nacional" as const, label: "Envio Nacional", icon: MapPin },
                  { id: "internacional" as const, label: "Internacional", icon: Globe },
                ]
              ).map((opt) => {
                const Icon = opt.icon;
                const active = selectedOrigin === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleOriginChange(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-[#3b2117] text-[#fdf8f5] shadow-2xs"
                        : "border border-[#ead6ca] bg-[#fdf8f5] text-[#6e4b3c] hover:bg-[#faf0ea] hover:text-[#3b2117]"
                    }`}
                  >
                    {Icon && (
                      <Icon className={`h-3.5 w-3.5 ${active ? "text-[#e7be8a]" : "text-[#b57e48]"}`} />
                    )}
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[#b57e48] shrink-0" />
              <select
                value={selectedDelivery}
                onChange={(e) => handleDeliveryChange(e.target.value as DeliveryFilterKey)}
                aria-label="Filtrar por prazo de entrega"
                className="rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3 py-1.5 text-xs font-semibold text-[#3b2117] focus:border-[#b57e48] focus:bg-white focus:outline-none"
              >
                <option value="todos">Qualquer prazo de entrega</option>
                <option value="ate-10">Entrega rápida (até 10 dias)</option>
                <option value="ate-15">Até 15 dias</option>
                <option value="ate-20">Até 20 dias</option>
                <option value="acima-20">Acima de 20 dias</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {categorias.map((cat) => {
              const active = selectedCategory === cat;
              const count =
                cat === "Todas" ? totalCatalogCount : categoryCounts[cat] ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-[#3b2117] text-[#fdf8f5] shadow-xs"
                      : "bg-[#faf0ea] text-[#6e4b3c] hover:bg-[#f2d6c7] hover:text-[#3b2117]"
                  }`}
                >
                  <span>{cat}</span>
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                        active
                          ? "bg-white/20 text-[#f5dec9]"
                          : "bg-white/80 text-[#8c634f]"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-full border border-[#d9b28a] bg-white px-3 py-1.5 text-xs font-bold text-[#8c5a2b] transition hover:bg-[#faf0ea] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Limpar filtros
              </button>
            )}

            {loading && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-[#8c634f]">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#b57e48]" />
                Atualizando vitrine...
              </span>
            )}
          </div>
        </div>

        {/* Grade de produtos */}
        {displayedProducts.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-[#dfbfb0] bg-white p-12 text-center">
            <img
              src="/images/brand/logo-ln.jpg"
              alt="Logo Studio Laura Nascimento"
              className="mx-auto mb-4 h-16 w-16 rounded-full border-2 border-[#d4a36e] object-cover shadow-xs"
            />
            {hasActiveFilters ? (
              <>
                <p className="font-serif-brand text-lg font-bold text-[#3b2117]">
                  Nenhum produto encontrado com os filtros selecionados
                </p>
                <p className="mt-1 text-sm text-[#6e4b3c]">
                  Tente limpar os filtros ou buscar por outro termo.
                </p>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="mt-4 rounded-xl bg-[#3b2117] px-4 py-2 text-sm font-semibold text-[#fdf8f5] hover:bg-[#543022] cursor-pointer"
                >
                  Limpar filtros
                </button>
              </>
            ) : (
              <>
                <p className="font-serif-brand text-lg font-bold text-[#3b2117]">
                  Novas ofertas sendo selecionadas!
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6e4b3c]">
                  Nossa vitrine exibe apenas produtos selecionados e verificados pela curadoria da{" "}
                  <strong>LNStore • Laura Nascimento</strong>. Em breve novas ofertas especiais
                  estarão disponíveis aqui.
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
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#ead6ca] bg-white shadow-2xs transition duration-200 hover:-translate-y-1 hover:border-[#d4a36e] hover:shadow-xl hover:shadow-[#3b2117]/8"
                >
                  <Link
                    href={`/produto/${encodeURIComponent(product.id)}`}
                    className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-white p-2 border-b border-[#f2e2d8]"
                  >
                    <img
                      src={product.imagemPrincipal}
                      alt={product.titulo}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain transition duration-300 group-hover:scale-[1.03]"
                    />
                    {descontoPercent > 5 && (
                      <span className="absolute right-3 top-3 rounded-full bg-gradient-to-r from-[#c48d53] to-[#a67038] px-2.5 py-1 text-[11px] font-extrabold text-white shadow-xs">
                        -{descontoPercent}%
                      </span>
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#a6723e]">
                        {product.categoria}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6e4b3c]">
                        <Star className="h-3.5 w-3.5 fill-[#d4a36e] text-[#d4a36e]" />
                        {product.avaliacao.toFixed(1)}
                        <span className="text-[#9c7866]">({product.totalAvaliacoes})</span>
                      </span>
                    </div>

                    <Link
                      href={`/produto/${encodeURIComponent(product.id)}`}
                      className="mt-2 line-clamp-2 text-base font-bold text-[#3b2117] leading-snug hover:text-[#a6723e]"
                    >
                      {product.titulo}
                    </Link>

                    <p className="mt-2 line-clamp-2 flex-1 text-xs text-[#6e4b3c] leading-relaxed">
                      {product.descricaoCurta}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#7d5847]">
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#ead6ca] bg-[#fdf8f5] px-2.5 py-0.5 text-[#5c392a]">
                        {product.origemEnvio === "nacional" ? (
                          <>
                            <MapPin className="h-3 w-3 text-[#b57e48]" />
                            Envio Nacional
                          </>
                        ) : (
                          <>
                            <Globe className="h-3 w-3 text-[#b57e48]" />
                            Envio Internacional
                          </>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#8c634f]">
                        <Truck className="h-3 w-3 text-[#b57e48]" />
                        {product.prazoEntrega}
                      </span>
                    </div>

                    <div className="mt-4 border-t border-[#f2e2d8] pt-3.5">
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-extrabold tracking-tight text-[#3b2117]">
                          {formatarBRL(product.precoBrl)}
                        </span>
                        <span className="text-xs text-[#a58677] line-through">
                          {formatarBRL(product.precoOriginalBrl)}
                        </span>
                      </div>
                      {product.modoAfiliado && product.linkAfiliado ? (
                        <p className="mt-1 text-[11px] font-semibold text-[#986432]">
                          Melhor preço verificado • Curadoria oficial LNStore
                        </p>
                      ) : (
                        <>
                          <p className="mt-1 text-[11px] font-medium text-[#8c5a2b]">
                            No Pix
                            {paymentOptions.pixDiscountPercent > 0
                              ? ` (${paymentOptions.pixDiscountPercent}% OFF)`
                              : ""}{" "}
                            • Impostos inclusos
                          </p>
                          {paymentOptions.creditCardEnabled && (
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#7d5847]">
                              <CreditCard className="h-3 w-3 shrink-0 text-[#b57e48]" />
                              ou até {paymentOptions.maxInstallments}x de{" "}
                              {formatarBRL(product.precoBrl / paymentOptions.maxInstallments)} no
                              cartão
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
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-3 py-2.5 text-xs font-bold text-white shadow-xs transition hover:brightness-105"
                        >
                          Ir à Oferta
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(product)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3b2117] px-3 py-2.5 text-xs font-bold text-[#fdf8f5] transition hover:bg-[#543022] cursor-pointer"
                        >
                          <ShoppingBag className="h-3.5 w-3.5 text-[#e7be8a]" />
                          Adicionar
                        </button>
                      )}
                      <Link
                        href={`/produto/${encodeURIComponent(product.id)}`}
                        className="inline-flex items-center justify-center rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3 py-2.5 text-xs font-bold text-[#3b2117] transition hover:bg-[#f6e4da]"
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
            <p className="text-xs text-[#7d5847]">
              Exibindo <strong>{displayedProducts.length}</strong> produtos na vitrine
            </p>
            {hasMore && (
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-[#d4a36e] bg-white px-6 py-3 text-sm font-bold text-[#3b2117] shadow-2xs transition hover:bg-[#3b2117] hover:text-[#fdf8f5] disabled:opacity-60 cursor-pointer"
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

      {/* Seção Editorial: Studio Laura Nascimento & Serviços */}
      <section id="sobre-laura" className="mx-auto max-w-6xl px-4 pt-16">
        <div className="overflow-hidden rounded-3xl border border-[#dfbfb0] bg-gradient-to-br from-[#faf0ea] via-[#fdf8f5] to-[#f4ded0] p-7 sm:p-10 shadow-xs">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="flex items-center gap-3.5">
                <img
                  src="/images/brand/logo-ln.jpg"
                  alt="Logo oficial Studio Laura Nascimento"
                  className="h-14 w-14 rounded-full border-2 border-[#d4a36e] object-cover shadow-xs shrink-0"
                />
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a6723e]">
                    Nosso Espaço de Beleza
                  </span>
                  <h2 className="font-serif-brand text-2xl sm:text-3xl font-bold text-[#3b2117] leading-tight">
                    Studio Laura Nascimento
                  </h2>
                </div>
              </div>

              <p className="font-serif-brand mt-4 text-lg italic text-[#8c5a2b]">
                &ldquo;Beleza, autoestima e bem-estar em um só lugar! Seu cuidado em boas mãos.&rdquo;
              </p>

              <p className="mt-3 text-sm text-[#6e4b3c] leading-relaxed">
                Além da nossa loja online com curadoria de ofertas, o{" "}
                <strong className="text-[#3b2117]">Studio Laura Nascimento</strong> oferece
                atendimento personalizado de estética, cílios, sobrancelhas, unhas e terapias
                relaxantes para você realçar sua beleza e se sentir ainda mais confiante.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href={whatsAgendamento}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105"
                >
                  <MessageCircle className="h-4 w-4" />
                  Agendar Horário no WhatsApp
                </a>
                <a
                  href="https://instagram.com/lauranascimento58"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#d4a36e] bg-white/80 px-4 py-3 text-sm font-bold text-[#3b2117] transition hover:bg-white"
                >
                  <Instagram className="h-4 w-4 text-[#b57e48]" />
                  @lauranascimento58
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-[#ead6ca] bg-white/85 p-5 sm:p-6 backdrop-blur">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#f2e2d8]">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#8c5a2b]">
                    Serviços &amp; Procedimentos
                  </p>
                  <span className="rounded-full bg-[#f6e4da] px-2.5 py-0.5 text-[11px] font-bold text-[#3b2117]">
                    Agenda Aberta
                  </span>
                </div>

                <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STUDIO_SERVICES.map((service) => (
                    <li
                      key={service}
                      className="flex items-center gap-2.5 rounded-xl border border-[#f2e2d8] bg-[#fdf8f5] px-3.5 py-2.5 text-xs font-semibold text-[#3b2117]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#b57e48] shrink-0" />
                      <span>{service}</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-4 text-center text-[11px] font-medium text-[#7d5847]">
                  Entre outros procedimentos • Garanta seu horário pelo WhatsApp
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl px-4 pt-14">
        <div className="rounded-3xl border border-[#ead6ca] bg-white p-8 sm:p-10 shadow-2xs">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#a6723e]">
              Transparência total
            </span>
            <h2 className="font-serif-brand mt-1 text-2xl sm:text-3xl font-bold text-[#3b2117]">
              Como funciona sua compra na LNStore
            </h2>
            <p className="mt-2 text-sm text-[#6e4b3c]">
              Selecionamos produtos reais e bem avaliados com transparência total de preços e
              suporte humanizado pelo WhatsApp.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#f2e2d8] bg-[#fdf8f5] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#3b2117] text-xs font-extrabold text-[#e7be8a]">
                1
              </span>
              <h3 className="mt-3 text-base font-bold text-[#3b2117]">
                Escolha sua oferta verificada
              </h3>
              <p className="mt-1.5 text-xs text-[#6e4b3c] leading-relaxed">
                Navegue por categorias selecionadas a dedo pela nossa curadoria — apenas produtos
                úteis, bem avaliados e com preço justo.
              </p>
            </div>

            <div className="rounded-2xl border border-[#f2e2d8] bg-[#fdf8f5] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#3b2117] text-xs font-extrabold text-[#e7be8a]">
                2
              </span>
              <h3 className="mt-3 text-base font-bold text-[#3b2117]">
                Compre com segurança
              </h3>
              <p className="mt-1.5 text-xs text-[#6e4b3c] leading-relaxed">
                Finalize sua compra com proteção ao comprador pela oferta promocional ou pague aqui
                via Pix ou Cartão de Crédito parcelado.
              </p>
            </div>

            <div className="rounded-2xl border border-[#f2e2d8] bg-[#fdf8f5] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-r from-[#b8824b] to-[#986432] text-xs font-extrabold text-white">
                3
              </span>
              <h3 className="mt-3 text-base font-bold text-[#3b2117]">
                Rastreie cada etapa até sua casa
              </h3>
              <p className="mt-1.5 text-xs text-[#6e4b3c] leading-relaxed">
                Você recebe o código de rastreio e acompanha todo o trajeto do seu pedido direto na
                nossa página de rastreamento.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e3c3a3] bg-[#faf0ea] px-5 py-4">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-[#3b2117]">
              <CheckCircle2 className="h-5 w-5 text-[#b57e48] shrink-0" />
              <span>
                Já tem um código de pedido? Consulte agora em nossa página integrada de rastreio.
              </span>
            </div>
            <Link
              href="/rastreio"
              className="rounded-xl bg-[#3b2117] px-4 py-2 text-xs font-bold text-[#fdf8f5] transition hover:bg-[#543022]"
            >
              Ir para Rastreio
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
