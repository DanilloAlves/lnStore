"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Bookmark,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  Globe,
  HardDrive,
  Layers,
  Link2,
  Loader2,
  Lock,
  LogOut,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  buildLNStoreBookmarklet,
  guessBeautyOrStoreCategory,
  type CapturedProductPayload,
} from "@/lib/bookmarklet";
import { STORE_CATEGORIES } from "@/lib/categories";
import { PRIORITY_CATEGORY_PRESETS } from "@/lib/content-filter";
import type {
  DhgateAffiliateOrder,
  DhgatePublicStatus,
} from "@/lib/dhgate-client";
import type { LiveExchangeRate } from "@/lib/exchange-rate";
import type {
  CustomSupplierProduct,
  ManagerSettings,
  StorageBackend,
} from "@/lib/store-settings";
import type { Product } from "@/lib/types";
import { formatarBRL } from "@/lib/validators";

interface AdminStatePayload {
  settings: ManagerSettings;
  exchangeRate: LiveExchangeRate;
  storageBackend: StorageBackend;
  isVercelWithoutPersistentStorage: boolean;
  cjConfigured: boolean;
  mercadoPagoConfigured: boolean;
  shopeeConfigured: boolean;
  aliexpressConfigured: boolean;
  dhgateStatus?: DhgatePublicStatus;
  banggoodConfigured: boolean;
  api1688Configured: boolean;
  isDefaultPassword: boolean;
}

interface AdminDashboardClientProps {
  initialAuthenticated: boolean;
}

function simularPrecoBrasilCliente(
  custoUsd: number,
  cotacaoEfetiva: number,
  freteUsd: number,
  icmsPercent: number,
  margemPercent: number
) {
  const baseUsd = Math.max(0.5, custoUsd) + Math.max(0, freteUsd);
  const baseBrl = baseUsd * cotacaoEfetiva;
  const iiUsd = baseUsd <= 50 ? baseUsd * 0.2 : Math.max(0, baseUsd * 0.6 - 20);
  const iiBrl = iiUsd * cotacaoEfetiva;
  const icmsRate = Math.min(Math.max(icmsPercent / 100, 0), 0.35);
  const subtotalComII = baseBrl + iiBrl;
  const icmsBrl = subtotalComII / (1 - icmsRate) - subtotalComII;
  const impostosBrl = iiBrl + icmsBrl;
  const custoTotalBrl = baseBrl + impostosBrl;
  const bruto = custoTotalBrl * (1 + margemPercent / 100);
  const inteiro = Math.floor(bruto);
  const decimal = bruto - inteiro;
  const precoFinal =
    bruto <= 10 ? Math.ceil(bruto) - 0.1 : decimal <= 0.4 ? inteiro + 0.9 : inteiro + 1.9;
  const lucroLiquido = Math.max(0, precoFinal - custoTotalBrl);

  return {
    baseBrl,
    impostosBrl,
    custoTotalBrl,
    precoFinal,
    lucroLiquido,
  };
}

export function AdminDashboardClient({
  initialAuthenticated,
}: AdminDashboardClientProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [loading, setLoading] = useState(initialAuthenticated);
  const [saving, setSaving] = useState(false);
  const [refreshingRate, setRefreshingRate] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [data, setData] = useState<AdminStatePayload | null>(null);
  const [form, setForm] = useState<ManagerSettings | null>(null);

  // Adicionar PIDs manualmente e palavras bloqueadas extras
  const [newPidInput, setNewPidInput] = useState("");
  const [newBlockedWord, setNewBlockedWord] = useState("");

  // Simulador de lucro
  const [simCustoUsd, setSimCustoUsd] = useState("10");

  // Busca integrada multi-fornecedor (Shopee / AliExpress / CJ / 1688 / Banggood)
  const [searchProvider, setSearchProvider] = useState<
    "shopee" | "aliexpress" | "cj" | "1688" | "banggood"
  >("shopee");
  const [cjQuery, setCjQuery] = useState("");
  const [cjSearching, setCjSearching] = useState(false);
  const [cjSearchError, setCjSearchError] = useState("");
  const [cjResults, setCjResults] = useState<Product[]>([]);

  // Importador de Product Feeds Admitad (XML / CSV)
  const [admitadFeedUrl, setAdmitadFeedUrl] = useState("");
  const [admitadLoja, setAdmitadLoja] = useState("AliExpress");
  const [admitadKeyword, setAdmitadKeyword] = useState("");
  const [admitadLimit, setAdmitadLimit] = useState("24");
  const [admitadMaxPrice, setAdmitadMaxPrice] = useState("250");
  const [admitadImporting, setAdmitadImporting] = useState(false);
  const [admitadSyncing, setAdmitadSyncing] = useState(false);
  const [admitadMsg, setAdmitadMsg] = useState("");
  const [admitadErr, setAdmitadErr] = useState("");

  // Sourcing 1688.com / Alibaba / Banggood via CJ
  const [sourcingUrl, setSourcingUrl] = useState("");
  const [sourcingName, setSourcingName] = useState("");
  const [sourcingImage, setSourcingImage] = useState("");
  const [sourcingSending, setSourcingSending] = useState(false);
  const [sourcingFeedback, setSourcingFeedback] = useState("");
  const [sourcingError, setSourcingError] = useState("");

  // Cadastro rápido Shopee / AliExpress / Banggood / 1688.com na vitrine
  const [quickImportUrl, setQuickImportUrl] = useState("");
  const [quickImporting, setQuickImporting] = useState(false);
  const [quickImportMsg, setQuickImportMsg] = useState("");
  const [quickImportErr, setQuickImportErr] = useState("");
  const [imageProcessing, setImageProcessing] = useState(false);
  const [bookmarkletCopied, setBookmarkletCopied] = useState(false);
  const [bookmarkletOrigin, setBookmarkletOrigin] = useState("https://lnstore-nu.vercel.app");
  const bookmarkletLinkRef = useRef<HTMLAnchorElement | null>(null);
  const publishBoxRef = useRef<HTMLDivElement | null>(null);
  // Integração DHgate Affiliate API (OAuth2, Pedidos/Comissões e Importação Export Products)
  const [dhgateCodeInput, setDhgateCodeInput] = useState("");
  const [dhgateOAuthLoading, setDhgateOAuthLoading] = useState(false);
  const [dhgateOAuthMsg, setDhgateOAuthMsg] = useState("");
  const [dhgateOAuthErr, setDhgateOAuthErr] = useState("");
  const [dhgateOrdersDays, setDhgateOrdersDays] = useState("30");
  const [dhgateOrdersLoading, setDhgateOrdersLoading] = useState(false);
  const [dhgateOrdersErr, setDhgateOrdersErr] = useState("");
  const [dhgateOrders, setDhgateOrders] = useState<DhgateAffiliateOrder[] | null>(null);
  const [dhgateOrdersSummary, setDhgateOrdersSummary] = useState<{
    totalCommissionEstUsd: number;
    totalCommissionConUsd: number;
    usdRate: number;
  } | null>(null);
  const [dhgateFeedUrl, setDhgateFeedUrl] = useState("");
  const [dhgateKeyword, setDhgateKeyword] = useState("");
  const [dhgateLimit, setDhgateLimit] = useState("24");
  const [dhgateMaxPrice, setDhgateMaxPrice] = useState("250");
  const [dhgateImporting, setDhgateImporting] = useState(false);
  const [dhgateImportMsg, setDhgateImportMsg] = useState("");
  const [dhgateImportErr, setDhgateImportErr] = useState("");

  const [newSupplierSource, setNewSupplierSource] = useState<
    "shopee" | "aliexpress" | "admitad" | "dhgate" | "banggood" | "1688"
  >("shopee");
  const [newSupplierTitle, setNewSupplierTitle] = useState("");
  const [newSupplierCategory, setNewSupplierCategory] = useState("Beleza & Skincare");
  const [newSupplierCurrency, setNewSupplierCurrency] = useState<"BRL" | "USD" | "CNY">("BRL");
  const [newSupplierCost, setNewSupplierCost] = useState("39.90");
  const [newSupplierImage, setNewSupplierImage] = useState("");
  const [newSupplierUrl, setNewSupplierUrl] = useState("");
  const [newSupplierDesc, setNewSupplierDesc] = useState("");
  const [newSupplierAffiliate, setNewSupplierAffiliate] = useState(true);

  // Filtros e edição dos anúncios publicados na vitrine
  const publishedListRef = useRef<HTMLDivElement | null>(null);
  const [publishedCategoryFilter, setPublishedCategoryFilter] = useState("Todas");
  const [publishedSearch, setPublishedSearch] = useState("");
  const [publishedStatusFilter, setPublishedStatusFilter] = useState<
    "todos" | "ativos" | "pausados"
  >("todos");
  const [editingProduct, setEditingProduct] = useState<CustomSupplierProduct | null>(
    null
  );
  const [editCostInput, setEditCostInput] = useState("");
  const [editError, setEditError] = useState("");
  const [editImageProcessing, setEditImageProcessing] = useState(false);
  const [pendingEditId, setPendingEditId] = useState<string | null>(null);

  // Sincronização automática e manual de preços
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [syncingProductId, setSyncingProductId] = useState<string | null>(null);
  const [priceSyncError, setPriceSyncError] = useState("");
  const [priceSyncReport, setPriceSyncReport] = useState<{
    totalVerificados: number;
    atualizados: number;
    semAlteracao: number;
    bloqueados: number;
    semLink: number;
    alterados: Array<{
      id: string;
      titulo: string;
      custoMoeda: string;
      precoAnterior: number;
      precoNovo: number;
    }>;
  } | null>(null);
  const [matchedExistingProductId, setMatchedExistingProductId] = useState<string | null>(
    null
  );

  // Navegação simplificada em abas do painel /admin
  const [activeTab, setActiveTab] = useState<
    "vitrine" | "categorias" | "pagamentos" | "integracoes"
  >("vitrine");
  const [publishMode, setPublishMode] = useState<"link" | "buscar" | "manual">("link");
  const [showExtraLinkFields, setShowExtraLinkFields] = useState(false);
  const [showBookmarkletTools, setShowBookmarkletTools] = useState(false);

  const findMatchingExistingProduct = (
    url: string,
    title: string,
    products: CustomSupplierProduct[]
  ): CustomSupplierProduct | null => {
    const cleanUrl = (url || "").trim().toLowerCase();
    const cleanTitle = (title || "").trim().toLowerCase();

    const extractCanonicalKey = (u: string): string | null => {
      const shp = u.match(/-i\.(\d+\.\d+)/i) || u.match(/\/product\/(\d+\/\d+)/i);
      if (shp?.[1]) return `shp:${shp[1].replace("/", ".")}`;
      const ali = u.match(/\/item\/(\d+)\.html/i);
      if (ali?.[1]) return `ali:${ali[1]}`;
      const bg = u.match(/-p-(\d+)\.html/i);
      if (bg?.[1]) return `bg:${bg[1]}`;
      const o1688 = u.match(/\/offer\/(\d+)\.html/i);
      if (o1688?.[1]) return `1688:${o1688[1]}`;
      try {
        const parsed = new URL(u);
        return `${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, "");
      } catch {
        return null;
      }
    };

    const targetKey = cleanUrl ? extractCanonicalKey(cleanUrl) : null;

    for (const prod of products) {
      const prodUrl = (prod.fornecedorUrl || "").trim().toLowerCase();
      if (cleanUrl && prodUrl) {
        if (cleanUrl === prodUrl) return prod;
        const prodKey = extractCanonicalKey(prodUrl);
        if (targetKey && prodKey && targetKey === prodKey) return prod;
      }
      if (cleanTitle.length >= 8 && prod.titulo.trim().toLowerCase() === cleanTitle) {
        return prod;
      }
    }
    return null;
  };

  const loadSettings = async (refreshRate = false) => {
    if (refreshRate) setRefreshingRate(true);
    else setLoading(true);
    setErrorMessage("");
    try {
      const resp = await fetch(
        `/api/admin/settings${refreshRate ? "?refreshRate=1" : ""}`,
        { cache: "no-store" }
      );
      if (resp.status === 401) {
        setAuthenticated(false);
        return;
      }
      const json = (await resp.json()) as AdminStatePayload & { error?: string };
      if (!resp.ok) {
        setErrorMessage(json.error || "Não foi possível carregar as configurações.");
        return;
      }
      setData(json);
      setForm(json.settings);
    } catch {
      setErrorMessage("Erro de conexão ao carregar o painel do gestor.");
    } finally {
      setLoading(false);
      setRefreshingRate(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      setBookmarkletOrigin(window.location.origin);
      // Salva payload vindo do favorito "Enviar p/ LNStore" mesmo se ainda precisar fazer login
      const hash = window.location.hash || "";
      if (hash.startsWith("#lnimport=")) {
        const rawPayload = hash.slice("#lnimport=".length);
        if (rawPayload) {
          sessionStorage.setItem("lnstore_pending_import", rawPayload);
          window.history.replaceState(null, "", window.location.pathname);
        }
      }

      // Captura ?edit=<id> caso o gestor tenha clicado em "Editar anúncio" direto da vitrine
      const searchParams = new URLSearchParams(window.location.search);
      const editId = searchParams.get("edit");
      if (editId) {
        setPendingEditId(editId);
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
  }, []);

  const bookmarkletCode = useMemo(
    () => buildLNStoreBookmarklet(bookmarkletOrigin),
    [bookmarkletOrigin]
  );

  useEffect(() => {
    if (bookmarkletLinkRef.current) {
      bookmarkletLinkRef.current.setAttribute("href", bookmarkletCode);
    }
  }, [bookmarkletCode, authenticated, loading, activeTab, publishMode, showBookmarkletTools]);

  useEffect(() => {
    if (authenticated) {
      loadSettings(false);
    }
  }, [authenticated]);

  // Aplica produto capturado em 1 clique assim que o painel carregar
  useEffect(() => {
    if (!authenticated || !form || typeof window === "undefined") return;
    const raw = sessionStorage.getItem("lnstore_pending_import");
    if (!raw) return;
    sessionStorage.removeItem("lnstore_pending_import");

    try {
      const parsed = JSON.parse(decodeURIComponent(raw)) as CapturedProductPayload;
      const capturedUrl = String(parsed.u || "").trim();
      const lowerUrl = capturedUrl.toLowerCase();
      const src: "shopee" | "aliexpress" | "admitad" | "dhgate" | "banggood" | "1688" =
        lowerUrl.includes("shopee.") || lowerUrl.includes("shope.ee")
          ? "shopee"
          : lowerUrl.includes("aliexpress.")
            ? "aliexpress"
            : lowerUrl.includes("geekbuying.")
              ? "admitad"
              : lowerUrl.includes("dhgate.")
                ? "dhgate"
                : lowerUrl.includes("banggood.")
                  ? "banggood"
                  : "1688";

      setNewSupplierSource(src);
      setNewSupplierCurrency(
        src === "banggood" || src === "dhgate" || src === "admitad" ? "USD" : "BRL"
      );
      if (parsed.t) {
        setNewSupplierTitle(parsed.t);
        setNewSupplierCategory(guessBeautyOrStoreCategory(parsed.t));
      }
      if (parsed.p) setNewSupplierCost(String(parsed.p).replace(",", "."));
      if (parsed.i) setNewSupplierImage(parsed.i);
      if (parsed.d) setNewSupplierDesc(parsed.d);
      if (capturedUrl) setNewSupplierUrl(capturedUrl);
      setNewSupplierAffiliate(
        src === "shopee" ||
          src === "aliexpress" ||
          src === "admitad" ||
          src === "dhgate" ||
          lowerUrl.includes("alibaba.com")
      );

      const isRawShopeeLink =
        src === "shopee" &&
        !lowerUrl.includes("s.shopee.com.br") &&
        !lowerUrl.includes("shope.ee");

      const existingMatch = findMatchingExistingProduct(
        capturedUrl,
        parsed.t || "",
        form.customSupplierProducts
      );
      setMatchedExistingProductId(existingMatch ? existingMatch.id : null);

      setQuickImportErr("");
      setQuickImportMsg(
        existingMatch
          ? `Produto já existe na sua vitrine ("${existingMatch.titulo}")! Clique em "Atualizar Preço deste Anúncio" abaixo para atualizar o valor sem duplicar e mantendo seu link de afiliado.`
          : isRawShopeeLink
            ? "Produto capturado 100% automático da sua tela (foto, preço e descrição)! Se quiser comissão de afiliado, substitua o link abaixo pelo seu link curto s.shopee.com.br/... e clique em Publicar Agora."
            : "Produto capturado 100% automático da sua tela! Confira a prévia abaixo e clique em Publicar Agora na Vitrine."
      );

      setActiveTab("vitrine");
      setPublishMode("link");
      setShowExtraLinkFields(!parsed.p || !parsed.i || !parsed.t);

      setTimeout(() => {
        publishBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 250);
    } catch {
      // ignora payload inválido
    }
  }, [authenticated, form]);

  // Abre automaticamente o modal de edição quando vindo de /admin?edit=<id>
  useEffect(() => {
    if (!authenticated || !form || !pendingEditId) return;
    const found = form.customSupplierProducts.find((p) => p.id === pendingEditId);
    setPendingEditId(null);
    if (!found) return;
    setEditingProduct({ ...found });
    setEditCostInput(String(found.custoOriginal));
    setEditError("");
    setTimeout(() => {
      publishedListRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 200);
  }, [authenticated, form, pendingEditId]);

  // Fecha o modal de edição ao pressionar ESC
  useEffect(() => {
    if (!editingProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditingProduct(null);
        setEditError("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingProduct]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    try {
      const resp = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setLoginError(json.error || "Senha inválida.");
        return;
      }
      setPassword("");
      setAuthenticated(true);
    } catch {
      setLoginError("Erro ao autenticar.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setData(null);
    setForm(null);
  };

  const saveSettingsPayload = async (
    payloadToSave: ManagerSettings,
    customSuccessMsg?: string
  ) => {
    setSaving(true);
    setSaveMessage("");
    setErrorMessage("");
    try {
      const resp = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadToSave),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setErrorMessage(json.error || "Falha ao salvar configurações.");
        return;
      }
      setForm(json.settings);
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: json.settings,
              exchangeRate: json.exchangeRate,
              storageBackend: json.storageBackend,
              isVercelWithoutPersistentStorage: json.isVercelWithoutPersistentStorage,
            }
          : prev
      );
      if (json.isVercelWithoutPersistentStorage) {
        setErrorMessage(
          "Atenção: seu projeto na Vercel está sem Upstash Redis conectado! Na Vercel, a vitrine (/) roda em outro servidor isolado e NÃO enxerga o produto salvo em memória temporária. Vá na Vercel → aba Storage → Create Database → Upstash Redis → conectar ao projeto e fazer Redeploy."
        );
      } else {
        setSaveMessage(
          customSuccessMsg ||
            "Configurações salvas! A vitrine já está exibindo as alterações."
        );
        setTimeout(() => setSaveMessage(""), 5000);
      }
    } catch {
      setErrorMessage("Erro de conexão ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!form) return;
    await saveSettingsPayload(form);
  };

  const addPidToCurated = (
    rawPids: string,
    override?: { tituloPt?: string; categoriaPt?: string }
  ) => {
    if (!form) return;
    const pids = rawPids
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pids.length === 0) return;

    const merged = Array.from(new Set([...form.cjCuratedPids, ...pids]));
    const nextOverrides = { ...form.cjCuratedOverrides };
    if (override && pids.length === 1) {
      nextOverrides[pids[0]] = {
        ...nextOverrides[pids[0]],
        ...override,
      };
    }

    setForm({
      ...form,
      cjCuratedPids: merged,
      cjCuratedOverrides: nextOverrides,
    });
    setNewPidInput("");
  };

  const removePid = (pid: string) => {
    if (!form) return;
    const nextOverrides = { ...form.cjCuratedOverrides };
    delete nextOverrides[pid];
    setForm({
      ...form,
      cjCuratedPids: form.cjCuratedPids.filter((p) => p !== pid),
      cjCuratedOverrides: nextOverrides,
    });
  };

  const updateOverride = (
    pid: string,
    field: "tituloPt" | "categoriaPt",
    value: string
  ) => {
    if (!form) return;
    setForm({
      ...form,
      cjCuratedOverrides: {
        ...form.cjCuratedOverrides,
        [pid]: {
          ...form.cjCuratedOverrides[pid],
          [field]: value,
        },
      },
    });
  };

  const togglePriorityCategory = (catId: string) => {
    if (!form) return;
    const exists = form.priorityCategories.includes(catId);
    setForm({
      ...form,
      priorityCategories: exists
        ? form.priorityCategories.filter((id) => id !== catId)
        : [...form.priorityCategories, catId],
    });
  };

  const movePriorityCategory = (catId: string, direction: -1 | 1) => {
    if (!form) return;
    const idx = form.priorityCategories.indexOf(catId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= form.priorityCategories.length) return;
    const next = [...form.priorityCategories];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setForm({ ...form, priorityCategories: next });
  };

  const addBlockedKeyword = () => {
    if (!form) return;
    const words = newBlockedWord
      .split(/[,;]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 2);
    if (words.length === 0) return;
    setForm({
      ...form,
      blockedKeywords: Array.from(new Set([...form.blockedKeywords, ...words])),
    });
    setNewBlockedWord("");
  };

  const removeBlockedKeyword = (word: string) => {
    if (!form) return;
    setForm({
      ...form,
      blockedKeywords: form.blockedKeywords.filter((w) => w !== word),
    });
  };

  const handleAddCustomSupplierProduct = () => {
    if (!form) return;
    const titulo = newSupplierTitle.trim();
    const custo = Number(newSupplierCost.replace(",", "."));
    if (titulo.length < 3 || !Number.isFinite(custo) || custo <= 0) {
      setErrorMessage("Informe título e custo válidos para adicionar o produto Banggood / 1688.");
      return;
    }

    const prefix =
      newSupplierSource === "shopee"
        ? "SHP"
        : newSupplierSource === "aliexpress"
          ? "ALI"
          : newSupplierSource === "admitad"
            ? "ADM"
            : newSupplierSource === "dhgate"
              ? "DHG"
              : newSupplierSource === "1688"
                ? "1688"
                : "BG";
    const id = `${prefix.toLowerCase()}-${Date.now().toString(36)}`;
    const novo: CustomSupplierProduct = {
      id,
      fonte: newSupplierSource,
      sku: `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      titulo,
      categoria: newSupplierCategory.trim() || "Beleza & Skincare",
      descricao:
        newSupplierDesc.trim() ||
        "Produto selecionado pela curadoria LNStore com ótimo custo-benefício.",
      imagem: newSupplierImage.trim() || "/images/products/suporte-magnetico.jpg",
      fornecedorUrl: newSupplierUrl.trim(),
      custoMoeda: newSupplierCurrency,
      custoOriginal: custo,
      prazoEntrega: newSupplierSource === "shopee" ? "5 a 14 dias úteis" : "12 a 25 dias corridos",
      modoAfiliado: newSupplierAffiliate && Boolean(newSupplierUrl.trim()),
      ativo: true,
    };

    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: [novo, ...form.customSupplierProducts],
    };

    setForm(updatedForm);
    setNewSupplierTitle("");
    setNewSupplierImage("");
    setNewSupplierUrl("");
    setNewSupplierDesc("");
    setQuickImportUrl("");
    setQuickImportMsg("");
    setQuickImportErr("");
    setMatchedExistingProductId(null);
    setErrorMessage("");

    // Salva automaticamente ao clicar em + Adicionar para publicar imediatamente na vitrine
    void saveSettingsPayload(
      updatedForm,
      `Produto "${titulo}" adicionado e publicado na vitrine!`
    );
  };

  const compressImageFileToDataUrl = (file: File) => {
    setImageProcessing(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          setNewSupplierImage(dataUrl);
        }
        setImageProcessing(false);
      };
      img.onerror = () => setImageProcessing(false);
      img.src = String(reader.result || "");
    };
    reader.onerror = () => setImageProcessing(false);
    reader.readAsDataURL(file);
  };

  const handleImagePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          compressImageFileToDataUrl(file);
          return;
        }
      }
    }
  };

  const compressEditImageFileToDataUrl = (file: File) => {
    setEditImageProcessing(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          setEditingProduct((prev) => (prev ? { ...prev, imagem: dataUrl } : prev));
        }
        setEditImageProcessing(false);
      };
      img.onerror = () => setEditImageProcessing(false);
      img.src = String(reader.result || "");
    };
    reader.onerror = () => setEditImageProcessing(false);
    reader.readAsDataURL(file);
  };

  const handleEditImagePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          compressEditImageFileToDataUrl(file);
          return;
        }
      }
    }
  };

  const handleQuickImportByLink = async () => {
    setQuickImportMsg("");
    setQuickImportErr("");
    const raw = quickImportUrl.trim();
    if (!/https?:\/\//i.test(raw)) {
      setQuickImportErr("Cole um link completo (ex.: https://s.shopee.com.br/... ou o texto de compartilhar da Shopee).");
      return;
    }

    setQuickImporting(true);
    try {
      const resp = await fetch("/api/admin/import-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setQuickImportErr(json.error || "Não foi possível ler este link.");
        return;
      }

      const d = json.dados;
      if (d) {
        setNewSupplierSource(d.fornecedor);
        setNewSupplierCurrency(d.moeda);
        if (d.titulo) setNewSupplierTitle(d.titulo);
        if (d.categoria) setNewSupplierCategory(d.categoria);
        if (d.preco) setNewSupplierCost(String(d.preco));
        if (d.imagem) setNewSupplierImage(d.imagem);
        if (d.descricao) setNewSupplierDesc(d.descricao);
        setNewSupplierUrl(d.linkOriginal || raw);
        setNewSupplierAffiliate(Boolean(d.modoAfiliadoSugerido));
        setShowExtraLinkFields(!d.titulo || !d.preco || !d.imagem);

        if (form) {
          const match = findMatchingExistingProduct(
            d.linkResolvido || d.linkOriginal || raw,
            d.titulo || "",
            form.customSupplierProducts
          );
          setMatchedExistingProductId(match ? match.id : null);
        }
      }
      setQuickImportMsg(json.aviso || "Dados preenchidos automaticamente!");
    } catch {
      setQuickImportErr("Erro de conexão ao analisar o link.");
    } finally {
      setQuickImporting(false);
    }
  };

  const updateCustomSupplierCategory = (id: string, categoria: string) => {
    if (!form) return;
    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: form.customSupplierProducts.map((p) =>
        p.id === id ? { ...p, categoria } : p
      ),
    };
    setForm(updatedForm);
    void saveSettingsPayload(updatedForm, `Categoria atualizada para "${categoria}"!`);
  };

  const openEditProductModal = (item: CustomSupplierProduct) => {
    setEditingProduct({ ...item });
    setEditCostInput(String(item.custoOriginal));
    setEditError("");
  };

  const closeEditProductModal = () => {
    setEditingProduct(null);
    setEditError("");
  };

  const handleSaveEditedProduct = () => {
    if (!form || !editingProduct) return;
    const titulo = editingProduct.titulo.trim();
    const custo = Number(editCostInput.replace(",", "."));
    if (titulo.length < 2) {
      setEditError("Informe um título válido com pelo menos 2 caracteres.");
      return;
    }
    if (!Number.isFinite(custo) || custo <= 0) {
      setEditError("Informe um preço/custo válido maior que zero.");
      return;
    }

    const updatedItem: CustomSupplierProduct = {
      ...editingProduct,
      titulo,
      categoria: editingProduct.categoria.trim() || "Beleza & Skincare",
      descricao:
        editingProduct.descricao.trim() ||
        "Produto selecionado pela curadoria LNStore com ótimo custo-benefício.",
      imagem:
        editingProduct.imagem.trim() || "/images/products/suporte-magnetico.jpg",
      fornecedorUrl: editingProduct.fornecedorUrl.trim(),
      fornecedorLabel: editingProduct.fornecedorLabel?.trim() || undefined,
      custoOriginal: custo,
      prazoEntrega:
        editingProduct.prazoEntrega.trim() ||
        (editingProduct.fonte === "shopee"
          ? "5 a 14 dias úteis"
          : "12 a 25 dias corridos"),
      modoAfiliado: Boolean(
        editingProduct.modoAfiliado && editingProduct.fornecedorUrl.trim()
      ),
      ativo: editingProduct.ativo !== false,
    };

    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: form.customSupplierProducts.map((p) =>
        p.id === updatedItem.id ? updatedItem : p
      ),
    };

    setForm(updatedForm);
    setEditingProduct(null);
    setEditError("");
    void saveSettingsPayload(
      updatedForm,
      `Anúncio "${titulo}" atualizado na vitrine!`
    );
  };

  const toggleCustomSupplierActive = (id: string) => {
    if (!form) return;
    const target = form.customSupplierProducts.find((p) => p.id === id);
    if (!target) return;
    const nextActive = target.ativo === false;
    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: form.customSupplierProducts.map((p) =>
        p.id === id ? { ...p, ativo: nextActive } : p
      ),
    };
    setForm(updatedForm);
    void saveSettingsPayload(
      updatedForm,
      nextActive
        ? `Anúncio "${target.titulo}" reativado na vitrine!`
        : `Anúncio "${target.titulo}" pausado (oculto na vitrine).`
    );
  };

  const removeCustomSupplierProduct = (id: string) => {
    if (!form) return;
    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: form.customSupplierProducts.filter((p) => p.id !== id),
    };
    setForm(updatedForm);
    void saveSettingsPayload(updatedForm, "Produto removido da vitrine!");
  };

  const handleUpdateMatchedProduct = () => {
    if (!form || !matchedExistingProductId) return;
    const existing = form.customSupplierProducts.find(
      (p) => p.id === matchedExistingProductId
    );
    if (!existing) {
      setMatchedExistingProductId(null);
      return;
    }

    const novoCusto = Number(newSupplierCost.replace(",", "."));
    if (!Number.isFinite(novoCusto) || novoCusto <= 0) {
      setErrorMessage("Informe um preço válido para atualizar o anúncio.");
      return;
    }

    const nowIso = new Date().toISOString();
    const keepAffiliateLink =
      existing.fornecedorUrl &&
      /s\.shopee\.com\.br|shope\.ee|s\.click\.aliexpress/i.test(
        existing.fornecedorUrl
      ) &&
      !/s\.shopee\.com\.br|shope\.ee|s\.click\.aliexpress/i.test(
        newSupplierUrl.trim()
      );

    const updatedItem: CustomSupplierProduct = {
      ...existing,
      precoAnterior:
        Math.abs(novoCusto - existing.custoOriginal) >= 0.01
          ? existing.custoOriginal
          : existing.precoAnterior,
      custoOriginal: novoCusto,
      custoMoeda: newSupplierCurrency,
      imagem: newSupplierImage.trim() || existing.imagem,
      fornecedorUrl: keepAffiliateLink
        ? existing.fornecedorUrl
        : newSupplierUrl.trim() || existing.fornecedorUrl,
      ultimaVerificacaoPreco: nowIso,
      ultimoStatusPreco:
        Math.abs(novoCusto - existing.custoOriginal) >= 0.01 ? "atualizado" : "ok",
      ultimoErroPreco: undefined,
    };

    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: form.customSupplierProducts.map((p) =>
        p.id === existing.id ? updatedItem : p
      ),
    };

    setForm(updatedForm);
    setMatchedExistingProductId(null);
    setNewSupplierTitle("");
    setNewSupplierImage("");
    setNewSupplierUrl("");
    setNewSupplierDesc("");
    setQuickImportUrl("");
    setQuickImportMsg("");
    setQuickImportErr("");

    void saveSettingsPayload(
      updatedForm,
      `Preço de "${existing.titulo}" atualizado (${existing.custoOriginal.toFixed(2)} → ${novoCusto.toFixed(2)})!`
    );
  };

  const handleSyncPrices = async (productId?: string) => {
    setPriceSyncError("");
    if (productId) {
      setSyncingProductId(productId);
    } else {
      setSyncingPrices(true);
      setPriceSyncReport(null);
    }

    try {
      const resp = await fetch("/api/admin/sync-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: productId || undefined,
          onlyActive: !productId,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setPriceSyncError(json.error || "Não foi possível sincronizar os preços.");
        return;
      }

      if (json.settings) {
        setForm(json.settings);
      }

      const resultados = Array.isArray(json.resultados) ? json.resultados : [];
      if (productId) {
        const single = resultados[0];
        if (single?.status === "atualizado") {
          setSaveMessage(
            `Preço de "${single.titulo}" atualizado (${Number(single.precoAnterior).toFixed(2)} → ${Number(single.precoNovo).toFixed(2)})!`
          );
          setTimeout(() => setSaveMessage(""), 6000);
        } else if (single?.status === "ok") {
          setSaveMessage(`Preço de "${single.titulo}" conferido — continua igual na loja.`);
          setTimeout(() => setSaveMessage(""), 5000);
        } else if (single?.mensagem) {
          setPriceSyncError(`${single.titulo}: ${single.mensagem}`);
        }
      } else {
        setPriceSyncReport({
          totalVerificados: Number(json.totalVerificados || 0),
          atualizados: Number(json.atualizados || 0),
          semAlteracao: Number(json.semAlteracao || 0),
          bloqueados: Number(json.bloqueados || 0),
          semLink: Number(json.semLink || 0),
          alterados: resultados
            .filter((r: { status?: string }) => r.status === "atualizado")
            .map(
              (r: {
                id: string;
                titulo: string;
                custoMoeda: string;
                precoAnterior: number;
                precoNovo: number;
              }) => ({
                id: r.id,
                titulo: r.titulo,
                custoMoeda: r.custoMoeda,
                precoAnterior: r.precoAnterior,
                precoNovo: r.precoNovo,
              })
            ),
        });
      }
    } catch {
      setPriceSyncError("Erro de conexão ao consultar preços nas lojas.");
    } finally {
      setSyncingPrices(false);
      setSyncingProductId(null);
    }
  };

  const toggleAutoPriceSync = (enabled: boolean) => {
    if (!form) return;
    const updatedForm: ManagerSettings = {
      ...form,
      autoPriceSyncEnabled: enabled,
    };
    setForm(updatedForm);
    void saveSettingsPayload(
      updatedForm,
      enabled
        ? "Atualização automática diária de preços ativada (todo dia às 07h)!"
        : "Atualização automática diária de preços desativada."
    );
  };

  const handleAdmitadImport = async (rawFileContent?: string) => {
    setAdmitadMsg("");
    setAdmitadErr("");
    if (!rawFileContent && !admitadFeedUrl.trim().startsWith("http")) {
      setAdmitadErr(
        "Cole a URL do Product Feed (XML ou CSV) da Admitad ou clique em 'Enviar XML/CSV'."
      );
      return;
    }

    setAdmitadImporting(true);
    try {
      const resp = await fetch("/api/admin/admitad-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedUrl: rawFileContent ? undefined : admitadFeedUrl.trim(),
          rawContent: rawFileContent || undefined,
          lojaNome: admitadLoja.trim() || "Admitad",
          keyword: admitadKeyword.trim() || undefined,
          maxPriceBrl: Number(admitadMaxPrice) || undefined,
          limit: Number(admitadLimit) || 24,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setAdmitadErr(json.error || "Não foi possível importar o feed da Admitad.");
        return;
      }
      if (json.settings) {
        setForm(json.settings);
      }
      setAdmitadMsg(json.mensagem || "Feed da Admitad importado com sucesso!");
      setAdmitadFeedUrl("");
    } catch {
      setAdmitadErr("Erro de rede ao importar feed da Admitad.");
    } finally {
      setAdmitadImporting(false);
    }
  };

  const handleSyncSavedAdmitadFeeds = async (feedId?: string) => {
    setAdmitadMsg("");
    setAdmitadErr("");
    setAdmitadSyncing(true);
    try {
      const resp = await fetch("/api/admin/admitad-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_all", feedId }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setAdmitadErr(json.error || "Não foi possível sincronizar os feeds da Admitad.");
        return;
      }
      if (json.settings) setForm(json.settings);
      setAdmitadMsg(json.mensagem || "Feeds da Admitad sincronizados com sucesso!");
    } catch {
      setAdmitadErr("Erro de rede ao sincronizar feeds da Admitad.");
    } finally {
      setAdmitadSyncing(false);
    }
  };

  const handleRemoveSavedAdmitadFeed = async (feedId: string) => {
    setAdmitadMsg("");
    setAdmitadErr("");
    try {
      const resp = await fetch("/api/admin/admitad-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove_feed", feedId }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setAdmitadErr(json.error || "Não foi possível remover o feed.");
        return;
      }
      if (json.settings) setForm(json.settings);
      setAdmitadMsg(json.mensagem || "Feed removido da atualização automática.");
    } catch {
      setAdmitadErr("Erro de rede ao remover feed da Admitad.");
    }
  };

  const handleToggleCatalogSource = (
    key:
      | "enableShopeeApi"
      | "enableDhgateCatalog"
      | "enableAliExpressApi"
      | "enableAdmitadCatalog"
      | "enableBanggoodApi"
      | "enable1688Api"
      | "enableCjCatalog",
    checked: boolean,
    label: string
  ) => {
    if (!form) return;
    const updatedForm: ManagerSettings = { ...form, [key]: checked };
    setForm(updatedForm);
    void saveSettingsPayload(
      updatedForm,
      checked
        ? `Catálogo ${label} ativado na vitrine!`
        : `Catálogo ${label} ocultado da vitrine!`
    );
  };

  const handleDhgateOAuth = async (action: "exchange" | "refresh" | "disconnect") => {
    setDhgateOAuthMsg("");
    setDhgateOAuthErr("");
    if (action === "exchange" && !dhgateCodeInput.trim()) {
      setDhgateOAuthErr("Cole o Authorization Code (ou a URL completa do Passo 2) acima.");
      return;
    }

    setDhgateOAuthLoading(true);
    try {
      const resp = await fetch("/api/admin/dhgate/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          code: action === "exchange" ? dhgateCodeInput.trim() : undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setDhgateOAuthErr(json.error || "Não foi possível autenticar na DHgate.");
        return;
      }
      if (json.dhgateStatus && data) {
        setData({ ...data, dhgateStatus: json.dhgateStatus });
      }
      setDhgateOAuthMsg(json.mensagem || "Conexão DHgate atualizada!");
      if (action === "exchange") setDhgateCodeInput("");
    } catch {
      setDhgateOAuthErr("Erro de rede ao conectar na DHgate.");
    } finally {
      setDhgateOAuthLoading(false);
    }
  };

  const handleFetchDhgateOrders = async () => {
    setDhgateOrdersErr("");
    setDhgateOrdersLoading(true);
    try {
      const resp = await fetch(
        `/api/admin/dhgate/orders?days=${encodeURIComponent(dhgateOrdersDays || "30")}`
      );
      const json = await resp.json();
      if (!resp.ok) {
        setDhgateOrdersErr(json.error || "Não foi possível consultar pedidos DHgate.");
        return;
      }
      setDhgateOrders(Array.isArray(json.orders) ? json.orders : []);
      setDhgateOrdersSummary({
        totalCommissionEstUsd: Number(json.totalCommissionEstUsd || 0),
        totalCommissionConUsd: Number(json.totalCommissionConUsd || 0),
        usdRate: Number(json.usdRate || cotacaoSimulada || 5.65),
      });
      if (json.dhgateStatus && data) {
        setData({ ...data, dhgateStatus: json.dhgateStatus });
      }
    } catch {
      setDhgateOrdersErr("Erro de rede ao consultar comissões na DHgate.");
    } finally {
      setDhgateOrdersLoading(false);
    }
  };

  const handleDhgateImport = async (rawFileContent?: string) => {
    setDhgateImportMsg("");
    setDhgateImportErr("");
    if (!rawFileContent && !dhgateFeedUrl.trim().startsWith("http")) {
      setDhgateImportErr(
        "Envie o arquivo CSV/XML exportado em aff.dhgate.com (Export Products) ou cole a URL do feed."
      );
      return;
    }

    setDhgateImporting(true);
    try {
      const resp = await fetch("/api/admin/dhgate/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedUrl: rawFileContent ? undefined : dhgateFeedUrl.trim(),
          rawContent: rawFileContent || undefined,
          keyword: dhgateKeyword.trim() || undefined,
          maxPriceBrl: Number(dhgateMaxPrice) || undefined,
          limit: Number(dhgateLimit) || 24,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setDhgateImportErr(json.error || "Não foi possível importar produtos da DHgate.");
        return;
      }
      if (json.settings) {
        setForm(json.settings);
      }
      setDhgateImportMsg(json.mensagem || "Produtos da DHgate importados com sucesso!");
      setDhgateFeedUrl("");
    } catch {
      setDhgateImportErr("Erro de rede ao importar produtos da DHgate.");
    } finally {
      setDhgateImporting(false);
    }
  };

  const handleRequestSourcing1688 = async () => {
    setSourcingFeedback("");
    setSourcingError("");
    if (!sourcingUrl.trim().startsWith("http") || sourcingName.trim().length < 3) {
      setSourcingError("Informe o link completo (https://...) e o nome do produto.");
      return;
    }

    setSourcingSending(true);
    try {
      const resp = await fetch("/api/admin/sourcing-1688", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: sourcingUrl.trim(),
          productName: sourcingName.trim(),
          productImage: sourcingImage.trim() || undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setSourcingError(json.error || "Falha ao solicitar sourcing.");
        return;
      }
      setSourcingFeedback(json.mensagem || "Solicitação enviada para a CJ Dropshipping!");
      setSourcingUrl("");
      setSourcingName("");
      setSourcingImage("");
    } catch {
      setSourcingError("Erro de rede ao solicitar sourcing na CJ.");
    } finally {
      setSourcingSending(false);
    }
  };

  const handleCJSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setCjSearchError("");
    if (!cjQuery.trim()) return;
    setCjSearching(true);
    const endpoint =
      searchProvider === "shopee"
        ? "/api/admin/shopee-search"
        : searchProvider === "aliexpress"
          ? "/api/admin/aliexpress-search"
          : searchProvider === "1688"
            ? "/api/admin/1688-search"
            : searchProvider === "banggood"
              ? "/api/admin/banggood-search"
              : "/api/admin/cj-search";
    try {
      const resp = await fetch(`${endpoint}?q=${encodeURIComponent(cjQuery.trim())}`);
      const json = await resp.json();
      if (!resp.ok) {
        setCjSearchError(json.error || "Não foi possível buscar neste fornecedor.");
        setCjResults([]);
        return;
      }
      setCjResults(json.produtos || []);
    } catch {
      setCjSearchError("Erro de rede ao consultar o fornecedor.");
    } finally {
      setCjSearching(false);
    }
  };

  const publishApiResultToShowcase = (prod: Product) => {
    if (!form) return;
    if (prod.fonte === "cj" || prod.fonte === "demo") {
      addPidToCurated(prod.pid);
      return;
    }

    const alreadyInCustom = form.customSupplierProducts.some(
      (p) => p.id.toLowerCase() === prod.id.toLowerCase()
    );
    if (alreadyInCustom) return;

    const nowIso = new Date().toISOString();
    const fonte: CustomSupplierProduct["fonte"] =
      prod.fonte === "shopee"
        ? "shopee"
        : prod.fonte === "aliexpress"
          ? "aliexpress"
          : prod.fonte === "admitad"
            ? "admitad"
            : prod.fonte === "1688"
              ? "1688"
              : "banggood";

    const custoMoeda: CustomSupplierProduct["custoMoeda"] =
      prod.custoMoeda || (fonte === "shopee" || fonte === "aliexpress" ? "BRL" : "USD");
    const custoOriginal =
      prod.custoOriginal && prod.custoOriginal > 0
        ? prod.custoOriginal
        : custoMoeda === "BRL"
          ? prod.precoBrl
          : prod.precoUsd;

    const novo: CustomSupplierProduct = {
      id: prod.id,
      fonte,
      sku: prod.sku || prod.id,
      titulo: prod.titulo,
      categoria:
        prod.categoria && prod.categoria !== "Seleção LNStore"
          ? prod.categoria
          : guessBeautyOrStoreCategory(prod.titulo),
      descricao:
        prod.descricaoCurta ||
        "Produto selecionado pela curadoria LNStore com ótimo custo-benefício.",
      imagem: prod.imagemPrincipal || "/images/products/suporte-magnetico.jpg",
      fornecedorUrl: prod.linkAfiliado || prod.fornecedorUrl || "",
      custoMoeda,
      custoOriginal: Math.round(custoOriginal * 100) / 100,
      prazoEntrega:
        prod.prazoEntrega ||
        (fonte === "shopee" ? "5 a 14 dias úteis" : "12 a 25 dias corridos"),
      modoAfiliado: Boolean(prod.modoAfiliado && (prod.linkAfiliado || prod.fornecedorUrl)),
      ativo: true,
      ultimaVerificacaoPreco: nowIso,
      ultimoStatusPreco: "ok",
    };

    const updatedForm: ManagerSettings = {
      ...form,
      customSupplierProducts: [novo, ...form.customSupplierProducts],
    };

    setForm(updatedForm);
    void saveSettingsPayload(
      updatedForm,
      `Produto "${prod.titulo}" publicado no topo da vitrine e disponível para edição!`
    );
  };

  const addApiResultToCurated = (prod: Product) => {
    if (!form) return;
    if (prod.fonte === "shopee") {
      const cleanId = prod.id.replace(/^SHP-/i, "");
      setForm({
        ...form,
        curatedShopeeIds: Array.from(new Set([...form.curatedShopeeIds, cleanId])),
      });
    } else if (prod.fonte === "aliexpress") {
      const cleanId = prod.id.replace(/^ALI-/i, "");
      setForm({
        ...form,
        curatedAliExpressIds: Array.from(new Set([...form.curatedAliExpressIds, cleanId])),
      });
    } else if (prod.fonte === "1688") {
      const cleanId = prod.id.replace(/^1688-/i, "");
      setForm({
        ...form,
        curated1688Ids: Array.from(new Set([...form.curated1688Ids, cleanId])),
      });
    } else if (prod.fonte === "banggood") {
      const cleanId = prod.id.replace(/^BG-/i, "");
      setForm({
        ...form,
        curatedBanggoodIds: Array.from(new Set([...form.curatedBanggoodIds, cleanId])),
      });
    } else {
      addPidToCurated(prod.pid);
    }
  };

  const cotacaoSimulada = useMemo(() => {
    if (!form || !data) return 5.65;
    if (form.usdRateMode === "manual") {
      return Number(form.usdToBrlManual) || 5.65;
    }
    const base = data.exchangeRate.cotacaoBase || 5.65;
    return Math.round(base * (1 + (Number(form.usdSpreadPercent) || 0) / 100) * 100) / 100;
  }, [form, data]);

  const publishedCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of form?.customSupplierProducts || []) {
      counts[item.categoria] = (counts[item.categoria] || 0) + 1;
    }
    return counts;
  }, [form?.customSupplierProducts]);

  const publishedCategories = useMemo(() => {
    const unique = Object.keys(publishedCategoryCounts).sort((a, b) =>
      a.localeCompare(b, "pt-BR")
    );
    return ["Todas", ...unique];
  }, [publishedCategoryCounts]);

  const filteredPublishedProducts = useMemo(() => {
    const list = form?.customSupplierProducts || [];
    const q = publishedSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (
        publishedCategoryFilter !== "Todas" &&
        item.categoria !== publishedCategoryFilter
      ) {
        return false;
      }
      if (publishedStatusFilter === "ativos" && item.ativo === false) {
        return false;
      }
      if (publishedStatusFilter === "pausados" && item.ativo !== false) {
        return false;
      }
      if (q) {
        const haystack = [
          item.titulo,
          item.categoria,
          item.sku,
          item.descricao,
          item.fornecedorLabel || "",
          item.fonte,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    form?.customSupplierProducts,
    publishedCategoryFilter,
    publishedStatusFilter,
    publishedSearch,
  ]);

  const simulacao = useMemo(() => {
    if (!form) return null;
    const usd = Number(simCustoUsd.replace(",", ".")) || 0;
    return simularPrecoBrasilCliente(
      usd,
      cotacaoSimulada,
      form.estimatedShippingUsd,
      form.icmsRatePercent,
      form.profitMarginPercent
    );
  }, [simCustoUsd, cotacaoSimulada, form]);

  // === TELA DE LOGIN ===
  if (!authenticated) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-950">
            Painel do Gestor
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Acesse para editar margem de lucro, cotação do dólar automática, modo de pedido CJ e
            produtos da vitrine.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Senha do Gestor
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite a senha do gestor"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>

            {loginError && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 border border-rose-200">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
            >
              {loginLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Entrar no Painel"
              )}
            </button>
          </form>

          <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
            Configure a variável <code className="font-mono text-slate-700">ADMIN_PASSWORD</code>{" "}
            na Vercel para definir sua senha pessoal. Enquanto não configurada, a senha inicial é{" "}
            <code className="font-mono font-bold text-slate-700">lnstore123</code>.
          </p>
        </div>
      </main>
    );
  }

  if (loading || !form || !data) {
    return (
      <main className="mx-auto flex max-w-6xl items-center justify-center px-4 py-24">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Carregando configurações do gestor e cotação do dólar...
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {/* Topo */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
            <Settings2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-950">
              Configurações do Gestor
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              Controle dólar automático, margem de lucro, pedidos CJ e produtos da vitrine em tempo
              real.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Ver Vitrine
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar Alterações
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </div>

      {/* Avisos de segurança / persistência */}
      <div className="mt-5 space-y-2.5">
        {data.isDefaultPassword && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              <strong>Segurança:</strong> você ainda está usando a senha padrão (
              <code className="font-mono">lnstore123</code>). Cadastre a variável{" "}
              <code className="font-mono font-bold">ADMIN_PASSWORD</code> nas Environment Variables
              da Vercel para proteger seu painel.
            </span>
          </div>
        )}

        {data.isVercelWithoutPersistentStorage && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950">
            <Cloud className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
            <span>
              <strong>Persistência permanente na Vercel:</strong> sem um banco conectado, as edições
              feitas aqui ficam apenas em memória temporária da Vercel. Para salvar permanentemente
              (grátis), abra seu projeto na Vercel → aba <strong>Storage</strong> →{" "}
              <strong>Create Database → Upstash Redis</strong> → conectar ao projeto e fazer 1
              Redeploy. O código já detecta o Redis automaticamente!
            </span>
          </div>
        )}

        {saveMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {saveMessage}
          </div>
        )}

        {errorMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            {errorMessage}
          </div>
        )}
      </div>

      {/* Cards de Status */}
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Dólar Aplicado na Loja
            </span>
            <button
              type="button"
              onClick={() => loadSettings(true)}
              disabled={refreshingRate}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${refreshingRate ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-950">
              R$ {cotacaoSimulada.toFixed(2).replace(".", ",")}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {form.usdRateMode === "auto"
                ? `(base R$ ${data.exchangeRate.cotacaoBase.toFixed(2)} + ${form.usdSpreadPercent}% spread)`
                : "(modo manual)"}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Yuan (1688): <strong className="text-slate-700">R$ {data.exchangeRate.cotacaoCnyEfetiva.toFixed(2).replace(".", ",")}</strong> • Fonte:{" "}
            <strong className="text-slate-700">
              {data.exchangeRate.fonte === "awesomeapi"
                ? "AwesomeAPI (ao vivo)"
                : data.exchangeRate.fonte === "er-api"
                  ? "Open ER-API"
                  : "Manual"}
            </strong>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Integrações Conectadas
          </span>
          <div className="mt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Shopee Brasil API (Grátis)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  data.shopeeConfigured
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {data.shopeeConfigured ? "Ativa" : "Sem Chave"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">AliExpress API (Grátis)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  data.aliexpressConfigured
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {data.aliexpressConfigured ? "Ativa" : "Sem Chave"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">DHgate Affiliate API</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  data.dhgateStatus?.authorized
                    ? "bg-emerald-100 text-emerald-800"
                    : data.dhgateStatus?.configured
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {data.dhgateStatus?.authorized
                  ? "Conectada"
                  : data.dhgateStatus?.configured
                    ? "Falta Code (Step 2)"
                    : "Sem Chave"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">CJ Dropshipping (Oculta)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  form.enableCjCatalog && data.cjConfigured
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {form.enableCjCatalog && data.cjConfigured ? "Visível" : "Oculta na Vitrine"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Mercado Pago (Cartão)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  data.mercadoPagoConfigured
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {data.mercadoPagoConfigured ? "Conectado" : "Sem Token"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Persistência do Painel
          </span>
          <div className="mt-2 flex items-center gap-2">
            {data.storageBackend === "redis" ? (
              <Cloud className="h-4 w-4 text-emerald-600" />
            ) : (
              <HardDrive className="h-4 w-4 text-slate-600" />
            )}
            <span className="text-base font-extrabold text-slate-950">
              {data.storageBackend === "redis"
                ? "Nuvem (Redis)"
                : data.storageBackend === "file"
                  ? "Arquivo Local"
                  : "Memória Temporária"}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Última atualização: {new Date(form.updatedAt).toLocaleString("pt-BR")}
          </p>
        </div>
      </div>

      {/* Navegação simplificada em abas */}
      <nav
        aria-label="Seções do painel do gestor"
        className="mt-6 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs"
      >
        {(
          [
            {
              id: "vitrine" as const,
              label: "Vitrine & Produtos",
              icon: Store,
              badge: form.customSupplierProducts.length,
            },
            {
              id: "categorias" as const,
              label: "Categorias & Filtros",
              icon: Layers,
              badge: form.priorityCategories.length,
            },
            {
              id: "pagamentos" as const,
              label: "Pagamentos & Câmbio",
              icon: CreditCard,
            },
            {
              id: "integracoes" as const,
              label: "Fornecedores & Avançado",
              icon: Globe,
            },
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex flex-1 min-w-[155px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? "text-emerald-400" : "text-slate-400"}`} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <form onSubmit={handleSave} className="mt-5 space-y-6">
        {/* BLOCO 1: CÂMBIO, MARGEM & SIMULADOR (Aba Pagamentos & Câmbio) */}
        {activeTab === "pagamentos" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex items-center gap-2.5">
            <DollarSign className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-extrabold text-slate-950">
              1. Cotação do Dólar, Impostos e Margem de Lucro
            </h2>
          </div>

          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-5">
              {/* Modo do dólar */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Modo de Cotação USD → BRL
                </label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, usdRateMode: "auto" })}
                    className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      form.usdRateMode === "auto"
                        ? "border-emerald-600 bg-emerald-50/70"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-950">
                      Automático da Internet
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Puxa a cotação comercial em tempo real (atualiza a cada 15 min).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setForm({ ...form, usdRateMode: "manual" })}
                    className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      form.usdRateMode === "manual"
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-950">Fixo Manual</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Você trava exatamente o valor do dólar que deseja usar.
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {form.usdRateMode === "auto" ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Spread Cambial / IOF sobre o dólar (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="30"
                      value={form.usdSpreadPercent}
                      onChange={(e) =>
                        setForm({ ...form, usdSpreadPercent: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Ex.: 4% protege contra IOF e diferença do dólar cartão/remessa.
                    </p>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Cotação Manual (R$ por US$ 1,00)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="25"
                      value={form.usdToBrlManual}
                      onChange={(e) =>
                        setForm({ ...form, usdToBrlManual: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Sua Margem de Lucro (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="400"
                    value={form.profitMarginPercent}
                    onChange={(e) =>
                      setForm({ ...form, profitMarginPercent: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Aplicada sobre o custo total já com frete e impostos reservados.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Frete Médio Embutido (US$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={form.estimatedShippingUsd}
                    onChange={(e) =>
                      setForm({ ...form, estimatedShippingUsd: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Alíquota ICMS Remessa Conforme (%)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="35"
                    value={form.icmsRatePercent}
                    onChange={(e) =>
                      setForm({ ...form, icmsRatePercent: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Frete Grátis Standard para pedidos acima de (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="5000"
                    value={form.freeShippingThresholdBrl}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        freeShippingThresholdBrl: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Simulador ao vivo */}
            <div className="lg:col-span-5">
              <div className="h-full rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                    <Calculator className="h-4 w-4" />
                    Simulador de Lucro em Tempo Real
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Teste quanto vai sobrar no seu bolso para qualquer produto da CJ:
                  </p>

                  <div className="mt-4">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Preço do produto na CJ (US$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={simCustoUsd}
                      onChange={(e) => setSimCustoUsd(e.target.value)}
                      className="w-full rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  {simulacao && (
                    <div className="mt-4 space-y-2 rounded-xl bg-white p-4 border border-emerald-100 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Produto + frete (USD → BRL)</span>
                        <span className="font-semibold text-slate-900">
                          {formatarBRL(simulacao.baseBrl)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Impostos reservados (II + ICMS)</span>
                        <span className="font-semibold text-slate-900">
                          {formatarBRL(simulacao.impostosBrl)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 pt-2 text-slate-700">
                        <span>Custo total estimado</span>
                        <span className="font-bold text-slate-950">
                          {formatarBRL(simulacao.custoTotalBrl)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 pt-2 text-sm">
                        <span className="font-bold text-slate-900">Preço na Vitrine</span>
                        <span className="font-extrabold text-slate-950">
                          {formatarBRL(simulacao.precoFinal)}
                        </span>
                      </div>
                      <div className="flex justify-between rounded-lg bg-emerald-100/80 px-3 py-2 text-sm">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-900">
                          <TrendingUp className="h-4 w-4" />
                          Seu Lucro Estimado
                        </span>
                        <span className="font-extrabold text-emerald-800">
                          {formatarBRL(simulacao.lucroLiquido)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <p className="mt-3 text-[11px] text-slate-500">
                  O cliente paga o <strong>Preço na Vitrine</strong> no seu Pix; você paga o custo na
                  CJ e fica com a diferença.
                </p>
              </div>
            </div>
          </div>
        </section>
        )}

        {/* BLOCO 2: MODO DE PEDIDO CJ (Aba Fornecedores & Avançado) */}
        {activeTab === "integracoes" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-extrabold text-slate-950">
              2. Modo de Envio de Pedidos para a CJ Dropshipping
            </h2>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label
              className={`cursor-pointer rounded-2xl border p-5 transition ${
                form.cjOrderPayType === 3
                  ? "border-emerald-600 bg-emerald-50/60"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="cjOrderPayType"
                  checked={form.cjOrderPayType === 3}
                  onChange={() => setForm({ ...form, cjOrderPayType: 3 })}
                  className="mt-1 h-4 w-4 accent-emerald-600"
                />
                <div>
                  <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 mb-1">
                    RECOMENDADO PARA PIX MANUAL
                  </span>
                  <p className="text-sm font-bold text-slate-950">
                    Modo 3 — Criar Pré-pedido Seguro na CJ
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Envia o pedido com endereço e CPF para sua conta CJ sem descontar seu saldo.
                    Você só confirma e paga a CJ depois que o Pix cair na sua conta.
                  </p>
                </div>
              </div>
            </label>

            <label
              className={`cursor-pointer rounded-2xl border p-5 transition ${
                form.cjOrderPayType === 2
                  ? "border-slate-900 bg-slate-50"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="cjOrderPayType"
                  checked={form.cjOrderPayType === 2}
                  onChange={() => setForm({ ...form, cjOrderPayType: 2 })}
                  className="mt-1 h-4 w-4 accent-slate-900"
                />
                <div>
                  <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 mb-1">
                    DÉBITO IMEDIATO
                  </span>
                  <p className="text-sm font-bold text-slate-950">
                    Modo 2 — Pagar Automaticamente com Saldo CJ
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Debita sua carteira CJ assim que o cliente finaliza o checkout. Use apenas se
                    tiver saldo pré-carregado e confirmação automática de pagamento.
                  </p>
                </div>
              </div>
            </label>
          </div>
        </section>
        )}

        {/* BLOCO 3: CATEGORIAS PRIORITÁRIAS & FILTRO ANTI-CONTEÚDO ADULTO (Aba Categorias) */}
        {activeTab === "categorias" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Layers className="h-5 w-5 text-emerald-600" />
              <h2 className="text-lg font-extrabold text-slate-950">
                3. Priorizar Categorias &amp; Bloqueio de Conteúdo Adulto
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Filtro Anti-Sexshop Ativo (Permanente)
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            Produtos de sexshop, conteúdo adulto, lingerie erótica e itens sensíveis são bloqueados
            automaticamente em toda a loja. Escolha abaixo quais categorias deseja priorizar e a
            ordem em que elas aparecem na vitrine.
          </p>

          {/* Priorização de Armazéns da China (CN) e Baixo Custo */}
          <div className="mt-5 grid gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 md:grid-cols-12 md:items-center">
            <label className="md:col-span-7 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.prioritizeChinaLowCost}
                onChange={(e) =>
                  setForm({ ...form, prioritizeChinaLowCost: e.target.checked })
                }
                className="mt-1 h-4 w-4 accent-emerald-600"
              />
              <div>
                <p className="text-sm font-bold text-slate-950">
                  Priorizar Produtos Chineses (Armazém CN) e Menor Custo
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Filtra estoque direto na China (<code className="font-mono">countryCode=CN</code>),
                  prioriza fornecedores chineses de fábrica (1688 / CJ China) e ordena pelos menores
                  preços de custo para aumentar sua margem.
                </p>
              </div>
            </label>

            <div className="md:col-span-5">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Teto de Custo na Fábrica (US$) — 0 = sem limite
              </label>
              <input
                type="number"
                step="1"
                min="0"
                max="500"
                value={form.maxSourceCostUsd}
                onChange={(e) =>
                  setForm({ ...form, maxSourceCostUsd: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Dica: manter até US$ 35–42 deixa o pacote abaixo de US$ 50 (imposto reduzido no Brasil).
              </p>
            </div>
          </div>

          {/* Categorias ativas ordenáveis */}
          <div className="mt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Ordem de Prioridade na Vitrine ({form.priorityCategories.length} selecionadas)
            </h3>

            {form.priorityCategories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-4 text-xs text-amber-800">
                Nenhuma categoria marcada. Selecione pelo menos uma categoria abaixo ou cadastre
                PIDs curados na seção 4.
              </div>
            ) : (
              <div className="space-y-2">
                {form.priorityCategories.map((catId, index) => {
                  const preset = PRIORITY_CATEGORY_PRESETS.find((p) => p.id === catId);
                  if (!preset) return null;
                  return (
                    <div
                      key={catId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                          {index + 1}º
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-950">{preset.nomePt}</p>
                          <p className="truncate text-xs text-slate-500">{preset.descricao}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => movePriorityCategory(catId, -1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                          title="Subir prioridade"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === form.priorityCategories.length - 1}
                          onClick={() => movePriorityCategory(catId, 1)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                          title="Descer prioridade"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePriorityCategory(catId)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          title="Remover categoria"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Catálogo de nichos para ligar/desligar */}
          <div className="mt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Adicionar / Remover Categorias Seguras da CJ
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {PRIORITY_CATEGORY_PRESETS.map((preset) => {
                const active = form.priorityCategories.includes(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => togglePriorityCategory(preset.id)}
                    className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      active
                        ? "border-emerald-600 bg-emerald-50/70 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-950">
                        {preset.nomePt}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {active ? "Ativa" : "+ Ativar"}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                      {preset.descricao}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Palavras bloqueadas extras */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
              <Ban className="h-3.5 w-3.5 text-rose-600" />
              Palavras Bloqueadas Extras (além do bloqueio automático de sexshop/adulto)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newBlockedWord}
                onChange={(e) => setNewBlockedWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addBlockedKeyword();
                  }
                }}
                placeholder="Ex.: vape, knife, tattoo, wig (separe por vírgula)"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={addBlockedKeyword}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                Bloquear
              </button>
            </div>

            {form.blockedKeywords.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {form.blockedKeywords.map((word) => (
                  <span
                    key={word}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800"
                  >
                    {word}
                    <button
                      type="button"
                      onClick={() => removeBlockedKeyword(word)}
                      className="text-rose-500 hover:text-rose-800 cursor-pointer"
                      aria-label={`Remover bloqueio ${word}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
        )}

        {/* BLOCO 4: CURADORIA DE PRODUTOS CJ (Aba Fornecedores & Avançado) */}
        {activeTab === "integracoes" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <PackagePlus className="h-5 w-5 text-emerald-600" />
              <h2 className="text-lg font-extrabold text-slate-950">
                4. Produtos da Vitrine CJ (PIDs Curados + Busca na CJ)
              </h2>
            </div>

            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.curatedOnlyMode}
                onChange={(e) => setForm({ ...form, curatedOnlyMode: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Exibir apenas PIDs curados (ocultar busca automática)
            </label>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Adicione os PIDs dos produtos que quer vender na LNStore e, se quiser, traduza o título
            e categoria para português. Se a lista ficar vazia, a vitrine usa a palavra-chave padrão
            abaixo.
          </p>

          {/* Palavra-chave fallback */}
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Adicionar PID da CJ manualmente (pode colar vários separados por vírgula)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPidInput}
                  onChange={(e) => setNewPidInput(e.target.value)}
                  placeholder="Ex.: 17234567890, 17234567891"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addPidToCurated(newPidInput)}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Palavra-chave padrão (quando não houver PIDs curados)
              </label>
              <input
                type="text"
                value={form.cjDefaultKeyword}
                onChange={(e) => setForm({ ...form, cjDefaultKeyword: e.target.value })}
                placeholder="Ex.: car magnetic holder"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Lista de PIDs Curados */}
          <div className="mt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              PIDs Selecionados para a Vitrine ({form.cjCuratedPids.length})
            </h3>

            {form.cjCuratedPids.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
                Nenhum PID curado adicionado ainda. Use o buscador da CJ abaixo ou cole PIDs acima
                e clique em <strong>Salvar Alterações</strong>.
              </div>
            ) : (
              <div className="space-y-3">
                {form.cjCuratedPids.map((pid) => {
                  const ov = form.cjCuratedOverrides[pid] || {};
                  return (
                    <div
                      key={pid}
                      className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-12 md:items-center"
                    >
                      <div className="md:col-span-3">
                        <span className="block text-[10px] font-bold uppercase text-slate-500">
                          PID CJ
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900 break-all">
                          {pid}
                        </span>
                      </div>
                      <div className="md:col-span-5">
                        <input
                          type="text"
                          value={ov.tituloPt || ""}
                          onChange={(e) => updateOverride(pid, "tituloPt", e.target.value)}
                          placeholder="Título em português (opcional)"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <input
                          type="text"
                          value={ov.categoriaPt || ""}
                          onChange={(e) => updateOverride(pid, "categoriaPt", e.target.value)}
                          placeholder="Categoria (ex.: Automotivo)"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div className="md:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removePid(pid)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          aria-label={`Remover PID ${pid}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <span className="text-slate-600">Quer buscar produtos nas APIs (Shopee, AliExpress, CJ, 1688 ou Banggood)?</span>
            <button
              type="button"
              onClick={() => {
                setActiveTab("vitrine");
                setPublishMode("buscar");
                setSearchProvider("cj");
              }}
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
            >
              Abrir Buscador na aba Vitrine &amp; Produtos
            </button>
          </div>
        </section>
        )}

        {/* BLOCO 5: PAGAMENTOS — MERCADO PAGO CARTÃO DE CRÉDITO & PIX (Aba Pagamentos) */}
        {activeTab === "pagamentos" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <CreditCard className="h-5 w-5 text-sky-600" />
              <h2 className="text-lg font-extrabold text-slate-950">
                5. Pagamentos: Cartão de Crédito (Mercado Pago) &amp; Desconto Pix
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                data.mercadoPagoConfigured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {data.mercadoPagoConfigured
                ? "Mercado Pago Conectado"
                : "Falta MERCADO_PAGO_ACCESS_TOKEN na Vercel"}
            </span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={form.creditCardEnabled}
                onChange={(e) => setForm({ ...form, creditCardEnabled: e.target.checked })}
                className="h-4 w-4 accent-sky-600"
              />
              <div>
                <p className="text-sm font-bold text-slate-950">Aceitar Cartão de Crédito</p>
                <p className="text-xs text-slate-500">Checkout Pro oficial do Mercado Pago</p>
              </div>
            </label>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Máximo de Parcelas no Cartão
              </label>
              <select
                value={form.maxInstallments}
                onChange={(e) => setForm({ ...form, maxInstallments: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-sky-500 focus:bg-white focus:outline-none"
              >
                {[1, 2, 3, 4, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    Até {n}x no cartão
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Desconto extra pagando no Pix (%)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                max="25"
                value={form.pixDiscountPercent}
                onChange={(e) =>
                  setForm({ ...form, pixDiscountPercent: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Ex.: 5% para incentivar Pix sem taxa de cartão (0 = preço igual).
              </p>
            </div>
          </div>
        </section>
        )}

        {/* BLOCO 6A: INTEGRAÇÕES MULTI-FORNECEDOR (Aba Fornecedores & Avançado) */}
        {activeTab === "integracoes" && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Globe className="h-5 w-5 text-emerald-600" />
              <h2 className="text-lg font-extrabold text-slate-950">
                6. Multi-Fornecedor: Shopee, DHgate, AliExpress, Admitad, Banggood &amp; 1688
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableShopeeApi}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableShopeeApi", e.target.checked, "Shopee Brasil")
                  }
                  className="h-4 w-4 accent-orange-600"
                />
                Shopee Brasil
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableDhgateCatalog !== false}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableDhgateCatalog", e.target.checked, "DHgate")
                  }
                  className="h-4 w-4 accent-amber-600"
                />
                DHgate
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableAliExpressApi}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableAliExpressApi", e.target.checked, "AliExpress")
                  }
                  className="h-4 w-4 accent-orange-600"
                />
                AliExpress
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableAdmitadCatalog !== false}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableAdmitadCatalog", e.target.checked, "Admitad")
                  }
                  className="h-4 w-4 accent-indigo-600"
                />
                Admitad
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enable1688Api}
                  onChange={(e) =>
                    handleToggleCatalogSource("enable1688Api", e.target.checked, "Alibaba / 1688")
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                1688 / Alibaba
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableBanggoodApi}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableBanggoodApi", e.target.checked, "Banggood")
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                Banggood
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableCjCatalog}
                  onChange={(e) =>
                    handleToggleCatalogSource("enableCjCatalog", e.target.checked, "CJ Dropshipping")
                  }
                  className="h-4 w-4 accent-slate-600"
                />
                CJ Dropshipping
              </label>
            </div>
          </div>

          {/* Modo de venda Shopee & AliExpress (Afiliado com preço baixo vs Revenda no carrinho) */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4">
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Modo de venda — Shopee Brasil
              </label>
              <select
                value={form.shopeeSalesMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    shopeeSalesMode: e.target.value === "resale" ? "resale" : "affiliate",
                  })
                }
                className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="affiliate">
                  Oferta Direta / Afiliado (preço baixo da Shopee + comissão automática)
                </option>
                <option value="resale">
                  Revenda no Carrinho (Pix/Cartão LNStore + sua margem de lucro)
                </option>
              </select>
            </div>

            <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4">
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Modo de venda — AliExpress
              </label>
              <select
                value={form.aliexpressSalesMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    aliexpressSalesMode: e.target.value === "resale" ? "resale" : "affiliate",
                  })
                }
                className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="affiliate">
                  Oferta Direta / Afiliado (preço baixo do AliExpress + comissão automática)
                </option>
                <option value="resale">
                  Revenda no Carrinho (Pix/Cartão LNStore + sua margem de lucro)
                </option>
              </select>
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Cadastre produtos da <strong>Banggood</strong> (USD) ou da <strong>1688.com</strong>{" "}
            (Yuan ¥ CNY) diretamente na sua vitrine com conversão de câmbio e impostos automáticos,
            ou envie um link da 1688.com para a equipe de <strong>Sourcing da CJ Dropshipping</strong>{" "}
            comprar na China e enviar ao Brasil.
          </p>

          {/* Sub-bloco DHgate: OAuth2 (Step 2/3), Relatório de Comissões (Step 4) e Export Products */}
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                <Globe className="h-4 w-4 text-amber-700" />
                DHgate Affiliate API (OAuth 2.0, Comissões e Importação de Produtos)
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  data.dhgateStatus?.authorized
                    ? "bg-emerald-100 text-emerald-800"
                    : data.dhgateStatus?.configured
                      ? "bg-amber-200/80 text-amber-950"
                      : "bg-slate-200 text-slate-700"
                }`}
              >
                {data.dhgateStatus?.authorized
                  ? "OAuth Conectado • Renovação Automática"
                  : data.dhgateStatus?.configured
                    ? "Chaves OK • Aguardando Autorização (Step 2)"
                    : "Cadastre DHGATE_APP_KEY e DHGATE_APP_SECRET na Vercel"}
              </span>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-700">
                  <strong>Passo 2 &amp; 3 (OAuth 2.0):</strong> clique em{" "}
                  <strong>Autorizar na DHgate</strong>, faça login com sua conta de afiliado,
                  clique em <em>Authorize</em> e cole abaixo o valor de{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">code=</code> (ou a
                  URL inteira da barra de endereços).
                </p>
                {data.dhgateStatus?.hasAffiliateId ? (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    Affiliate ID ativo ({data.dhgateStatus.affiliateIdMasked})
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    Opcional: cadastre DHGATE_AFFILIATE_ID na Vercel para links automáticos
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                {data.dhgateStatus?.authorizeUrl ? (
                  <a
                    href={data.dhgateStatus.authorizeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700 shrink-0"
                  >
                    1. Autorizar na DHgate (Step 2)
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-500 shrink-0">
                    Defina DHGATE_APP_KEY na Vercel
                  </span>
                )}

                <input
                  type="text"
                  value={dhgateCodeInput}
                  onChange={(e) => setDhgateCodeInput(e.target.value)}
                  placeholder="Cole o code= ou a URL completa de retorno (ex.: https://aff.dhgate.com/?code=...)"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs focus:border-amber-500 focus:bg-white focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => handleDhgateOAuth("exchange")}
                  disabled={dhgateOAuthLoading || !data.dhgateStatus?.configured}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {dhgateOAuthLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "2. Conectar Token"
                  )}
                </button>
              </div>

              {data.dhgateStatus?.authorized && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                  <span>
                    Token ativo{" "}
                    {data.dhgateStatus.expiresAt
                      ? `• Próxima renovação antes de ${new Date(
                          data.dhgateStatus.expiresAt
                        ).toLocaleString("pt-BR")}`
                      : ""}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDhgateOAuth("refresh")}
                      disabled={dhgateOAuthLoading}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Renovar Token Agora
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDhgateOAuth("disconnect")}
                      disabled={dhgateOAuthLoading}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      Desconectar
                    </button>
                  </div>
                </div>
              )}

              {dhgateOAuthMsg && (
                <p className="text-xs font-bold text-emerald-800">{dhgateOAuthMsg}</p>
              )}
              {dhgateOAuthErr && (
                <p className="text-xs font-semibold text-rose-700">{dhgateOAuthErr}</p>
              )}
            </div>

            {/* Consulta de Comissões & Pedidos DHgate (dh.buyer.affiliate.list) */}
            {data.dhgateStatus?.authorized && (
              <div className="rounded-xl border border-amber-200/80 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900">
                      Relatório de Pedidos &amp; Comissões DHgate (Step 4 — API Oficial)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Consulta em tempo real via <code className="font-mono">dh.buyer.affiliate.list</code>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={dhgateOrdersDays}
                      onChange={(e) => setDhgateOrdersDays(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="7">Últimos 7 dias</option>
                      <option value="30">Últimos 30 dias</option>
                      <option value="60">Últimos 60 dias</option>
                      <option value="90">Últimos 90 dias</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleFetchDhgateOrders}
                      disabled={dhgateOrdersLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                    >
                      {dhgateOrdersLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Consultar Comissões
                    </button>
                  </div>
                </div>

                {dhgateOrdersErr && (
                  <p className="text-xs font-semibold text-rose-700">{dhgateOrdersErr}</p>
                )}

                {dhgateOrdersSummary && (
                  <div className="grid gap-2 sm:grid-cols-3 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <span className="text-[11px] text-slate-500">Pedidos no período</span>
                      <p className="mt-0.5 text-base font-extrabold text-slate-950">
                        {dhgateOrders?.length ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                      <span className="text-[11px] text-emerald-800">Comissão Estimada</span>
                      <p className="mt-0.5 text-base font-extrabold text-emerald-900">
                        US$ {dhgateOrdersSummary.totalCommissionEstUsd.toFixed(2)}{" "}
                        <span className="text-xs font-semibold">
                          ({formatarBRL(dhgateOrdersSummary.totalCommissionEstUsd * dhgateOrdersSummary.usdRate)})
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      <span className="text-[11px] text-amber-900">Comissão Confirmada</span>
                      <p className="mt-0.5 text-base font-extrabold text-amber-950">
                        US$ {dhgateOrdersSummary.totalCommissionConUsd.toFixed(2)}{" "}
                        <span className="text-xs font-semibold">
                          ({formatarBRL(dhgateOrdersSummary.totalCommissionConUsd * dhgateOrdersSummary.usdRate)})
                        </span>
                      </p>
                    </div>
                  </div>
                )}

                {dhgateOrders && dhgateOrders.length === 0 && (
                  <p className="text-xs text-slate-500">
                    Nenhum pedido de afiliado registrado na DHgate neste período ainda.
                  </p>
                )}

                {dhgateOrders && dhgateOrders.length > 0 && (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {dhgateOrders.map((ord) => (
                      <div
                        key={ord.orderNumber}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900">
                            #{ord.orderNumber}
                          </span>{" "}
                          <span className="text-slate-500">• {ord.orderCreateTime}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {ord.verifyStatus}
                          </span>
                          <span className="font-bold text-emerald-700">
                            Comissão: US$ {ord.commissionTotalEst.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Importar Produtos DHgate em Massa (Export Products do aff.dhgate.com) */}
            <div className="rounded-xl border border-amber-200/80 bg-white p-4 space-y-3">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">
                  Importar Produtos DHgate em Massa (Export Products — aff.dhgate.com)
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Em <strong>aff.dhgate.com → Products</strong>, clique em{" "}
                  <strong>Export Products</strong> e envie o arquivo CSV/XML abaixo (ou cole uma URL
                  de feed). Os links recebem automaticamente o seu{" "}
                  <code className="font-mono">DHGATE_AFFILIATE_ID</code>!
                </p>
              </div>

              <div className="grid gap-2.5 md:grid-cols-12">
                <input
                  type="url"
                  value={dhgateFeedUrl}
                  onChange={(e) => setDhgateFeedUrl(e.target.value)}
                  placeholder="URL do feed DHgate (opcional se enviar arquivo CSV/XML)"
                  className="md:col-span-6 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs focus:border-amber-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={dhgateKeyword}
                  onChange={(e) => setDhgateKeyword(e.target.value)}
                  placeholder="Filtrar palavras (opcional)"
                  className="md:col-span-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs focus:border-amber-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="number"
                  min="1"
                  max="80"
                  value={dhgateLimit}
                  onChange={(e) => setDhgateLimit(e.target.value)}
                  title="Quantidade máxima"
                  placeholder="Qtd"
                  className="md:col-span-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs font-bold text-center"
                />
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={dhgateMaxPrice}
                  onChange={(e) => setDhgateMaxPrice(e.target.value)}
                  title="Preço máximo em R$ (0 = sem limite)"
                  placeholder="Máx R$"
                  className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs font-bold"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDhgateImport()}
                  disabled={dhgateImporting}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                >
                  {dhgateImporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Importando DHgate...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      Importar URL DHgate
                    </>
                  )}
                </button>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer">
                  Enviar CSV / XML (Export Products)
                  <input
                    type="file"
                    accept=".csv,.tsv,.xml,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        void handleDhgateImport(String(reader.result || ""));
                      };
                      reader.readAsText(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {dhgateImportMsg && (
                <p className="text-xs font-bold text-emerald-800">{dhgateImportMsg}</p>
              )}
              {dhgateImportErr && (
                <p className="text-xs font-semibold text-rose-700">{dhgateImportErr}</p>
              )}
            </div>
          </div>

          {/* Sub-bloco 0: Importador de Product Feeds Admitad (XML / CSV em massa) */}
          <div className="mt-5 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                <Globe className="h-4 w-4 text-indigo-700" />
                Importar Produtos em Massa via Admitad (Product Feed XML / CSV)
              </h3>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                100% GRÁTIS • AliExpress, Temu, DHgate, Banggood, Shein
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              No painel da Admitad vá em <strong>Tools → Product Feeds</strong> (ou no programa
              aprovado) e copie a <strong>URL do Feed XML/CSV</strong> (ou baixe o arquivo). O site
              importa dezenas de produtos de uma vez já com foto, preço, filtro anti-sexshop e seu
              link de comissão da Admitad!
            </p>

            {/* Links Base Deeplink Automático Admitad (Alibaba.com & Geekbuying) */}
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-indigo-200 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-900">
                    Link Base Alibaba.com (Admitad CPA)
                  </label>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Deeplink Automático
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Converte qualquer link <strong>alibaba.com</strong> para{" "}
                  <code className="font-mono">?ulp=...</code> com sua comissão.
                </p>
                <input
                  type="url"
                  value={form.admitadAlibabaBaseUrl || ""}
                  onChange={(e) =>
                    setForm({ ...form, admitadAlibabaBaseUrl: e.target.value })
                  }
                  placeholder="https://rzekl.com/g/pm1aev55cl8e60b41f28219aa26f6f/"
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-indigo-200 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-900">
                    Link Base Geekbuying (Admitad CPA)
                  </label>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Deeplink Automático
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Converte qualquer link <strong>geekbuying.com</strong> para{" "}
                  <code className="font-mono">?ulp=...</code> com sua comissão.
                </p>
                <input
                  type="url"
                  value={form.admitadGeekbuyingBaseUrl || ""}
                  onChange={(e) =>
                    setForm({ ...form, admitadGeekbuyingBaseUrl: e.target.value })
                  }
                  placeholder="https://bywiola.com/g/78tuvzaw8k8e60b41f280267b86f6e/"
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-3 grid gap-2.5 md:grid-cols-12">
              <input
                type="url"
                value={admitadFeedUrl}
                onChange={(e) => setAdmitadFeedUrl(e.target.value)}
                placeholder="Cole a URL do Product Feed XML/CSV da Admitad (https://export.admitad.com/...)"
                className="md:col-span-5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={admitadLoja}
                onChange={(e) => setAdmitadLoja(e.target.value)}
                placeholder="Loja (ex.: Temu, AliExpress, DHgate)"
                className="md:col-span-2 rounded-xl border border-indigo-200 bg-white px-3 py-2.5 text-xs font-semibold focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={admitadKeyword}
                onChange={(e) => setAdmitadKeyword(e.target.value)}
                placeholder="Filtrar palavras (opcional: car, led)"
                className="md:col-span-2 rounded-xl border border-indigo-200 bg-white px-3 py-2.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="number"
                min="1"
                max="80"
                value={admitadLimit}
                onChange={(e) => setAdmitadLimit(e.target.value)}
                title="Quantidade máxima de produtos para importar"
                placeholder="Qtd"
                className="md:col-span-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-2.5 text-xs font-bold text-center"
              />
              <input
                type="number"
                min="0"
                step="1"
                value={admitadMaxPrice}
                onChange={(e) => setAdmitadMaxPrice(e.target.value)}
                title="Preço máximo em R$ (0 = sem limite)"
                placeholder="Máx R$"
                className="md:col-span-2 rounded-xl border border-indigo-200 bg-white px-2.5 py-2.5 text-xs font-bold"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleAdmitadImport()}
                disabled={admitadImporting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
              >
                {admitadImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Importando Feed...
                  </>
                ) : (
                  <>
                    <PackagePlus className="h-4 w-4" />
                    Importar Feed da Admitad para Vitrine
                  </>
                )}
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-4 py-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50 cursor-pointer">
                Enviar arquivo XML/CSV baixado
                <input
                  type="file"
                  accept=".xml,.yml,.csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      void handleAdmitadImport(String(reader.result || ""));
                    };
                    reader.readAsText(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

              {admitadMsg && (
                <p className="mt-2.5 text-xs font-bold text-emerald-800">{admitadMsg}</p>
              )}
              {admitadErr && (
                <p className="mt-2.5 text-xs font-semibold text-rose-700">{admitadErr}</p>
              )}

              {/* Lista de Feeds Admitad com atualização automática diária (Cron 07h) */}
              {Array.isArray(form.admitadFeeds) && form.admitadFeeds.length > 0 && (
                <div className="mt-4 rounded-xl border border-indigo-200 bg-white p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold text-slate-900">
                        Feeds Admitad com Atualização Automática Diária (todo dia às 07h)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Preços alterados são atualizados sozinhos e itens fora de estoque são
                        pausados automaticamente sem bloqueio anti-bot.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSyncSavedAdmitadFeeds()}
                      disabled={admitadSyncing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                    >
                      {admitadSyncing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Sincronizar Feeds Agora
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {form.admitadFeeds.map((feed) => (
                      <div
                        key={feed.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-900">
                              {feed.lojaNome}
                            </span>
                            <span className="font-mono text-[11px] text-slate-600 truncate max-w-md">
                              {feed.feedUrl}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {feed.lastSyncCount !== undefined
                              ? `${feed.lastSyncCount} produto(s) no feed`
                              : "Aguardando primeira sincronização"}
                            {feed.lastSyncUpdated
                              ? ` • ${feed.lastSyncUpdated} preço(s) alterado(s)`
                              : ""}
                            {feed.lastSyncAt
                              ? ` • Última sync: ${new Date(feed.lastSyncAt).toLocaleString("pt-BR")}`
                              : ""}
                          </p>
                          {feed.lastSyncError && (
                            <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
                              Erro: {feed.lastSyncError}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSyncSavedAdmitadFeeds(feed.id)}
                            disabled={admitadSyncing}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Atualizar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSavedAdmitadFeed(feed.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            aria-label={`Remover feed ${feed.lojaNome}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>

          {/* Sub-bloco A: Sourcing 1688 via CJ */}
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                <Link2 className="h-4 w-4 text-emerald-700" />
                Enviar link do Alibaba / 1688.com ou Banggood para Sourcing na CJ Dropshipping
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Cole apenas o link do produto no Alibaba, 1688.com ou Banggood (não precisa
                informar custo em Yuan). A CJ encontra a fábrica na China, faz o orçamento e gera
                um PID oficial com envio rastreado para o Brasil.
              </p>
              <div className="mt-3 grid gap-2.5 md:grid-cols-12">
                <input
                  type="url"
                  value={sourcingUrl}
                  onChange={(e) => setSourcingUrl(e.target.value)}
                  placeholder="Link do produto (alibaba.com/..., 1688.com/... ou banggood.com/...)"
                  className="md:col-span-4 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={sourcingName}
                  onChange={(e) => setSourcingName(e.target.value)}
                  placeholder="Nome do produto (ex.: Inflador Portátil 150 PSI)"
                  className="md:col-span-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
                <input
                  type="url"
                  value={sourcingImage}
                  onChange={(e) => setSourcingImage(e.target.value)}
                  placeholder="URL da foto (opcional: tentamos puxar automático; no Alibaba copie da miniatura)"
                  className="md:col-span-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRequestSourcing1688}
                  disabled={sourcingSending}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                >
                {sourcingSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Solicitar
                  </>
                )}
              </button>
            </div>
            {sourcingFeedback && (
              <p className="mt-2.5 text-xs font-semibold text-emerald-800">{sourcingFeedback}</p>
            )}
            {sourcingError && (
              <p className="mt-2.5 text-xs font-semibold text-rose-700">{sourcingError}</p>
            )}
          </div>
        </section>
        )}

        {/* ABA 1: VITRINE & PRODUTOS (Fluxo principal simplificado) */}
        {activeTab === "vitrine" && (
        <>
        {/* Controle rápido de quais lojas/fontes aparecem na vitrine */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-slate-950">
                Fontes Ativas no Catálogo da Vitrine
              </h2>
              <p className="text-xs text-slate-500">
                Marque ou desmarque para incluir ou ocultar os produtos de cada loja na vitrine em
                tempo real (salva automaticamente).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("integracoes")}
              className="self-start sm:self-auto text-xs font-bold text-amber-700 hover:text-amber-900 underline cursor-pointer"
            >
              Configurar DHgate / APIs →
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {(
              [
                {
                  key: "enableShopeeApi" as const,
                  label: "Shopee Brasil",
                  checked: form.enableShopeeApi,
                  accent: "accent-orange-600",
                },
                {
                  key: "enableDhgateCatalog" as const,
                  label: "DHgate",
                  checked: form.enableDhgateCatalog !== false,
                  accent: "accent-amber-600",
                },
                {
                  key: "enableAliExpressApi" as const,
                  label: "AliExpress",
                  checked: form.enableAliExpressApi,
                  accent: "accent-orange-600",
                },
                {
                  key: "enableAdmitadCatalog" as const,
                  label: "Admitad",
                  checked: form.enableAdmitadCatalog !== false,
                  accent: "accent-indigo-600",
                },
                {
                  key: "enableBanggoodApi" as const,
                  label: "Banggood",
                  checked: form.enableBanggoodApi,
                  accent: "accent-emerald-600",
                },
                {
                  key: "enable1688Api" as const,
                  label: "Alibaba / 1688",
                  checked: form.enable1688Api,
                  accent: "accent-emerald-600",
                },
                {
                  key: "enableCjCatalog" as const,
                  label: "CJ Dropshipping",
                  checked: form.enableCjCatalog,
                  accent: "accent-slate-600",
                },
              ]
            ).map((src) => (
              <label
                key={src.key}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  src.checked
                    ? "border-emerald-200 bg-emerald-50/70 text-slate-900"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                <input
                  type="checkbox"
                  checked={src.checked}
                  onChange={(e) =>
                    handleToggleCatalogSource(src.key, e.target.checked, src.label)
                  }
                  className={`h-4 w-4 ${src.accent}`}
                />
                <span>{src.label}</span>
              </label>
            ))}
          </div>
        </section>

        <section
          ref={publishBoxRef}
          id="publicar-produto-rapido"
          className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2.5">
              <PackagePlus className="h-5 w-5 text-emerald-600" />
              <div>
                <h2 className="text-lg font-extrabold text-slate-950">
                  Publicar Produto na Vitrine
                </h2>
                <p className="text-xs text-slate-500">
                  {data.shopeeConfigured
                    ? "Open API da Shopee ativa — cole um link ou busque por nome para publicar no topo da vitrine com seu link de afiliado oficial."
                    : "Cole o link do produto, busque na API ou cadastre manualmente."}
                </p>
              </div>
            </div>

            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
              {(
                [
                  { id: "link" as const, label: "Colar Link (Rápido)" },
                  { id: "buscar" as const, label: "Buscar na Shopee (API)" },
                  { id: "manual" as const, label: "Cadastro Manual" },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPublishMode(m.id)}
                  className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    publishMode === m.id
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-950"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* MODO BUSCA DIRETA NA API (Shopee / AliExpress / CJ / 1688 / Banggood) */}
          {publishMode === "buscar" && (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Pesquise em português na <strong>Shopee Brasil</strong> e publique em 1 clique no
                  topo da vitrine já com foto, preço real, comissão e link de afiliado!
                </p>
                <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100 p-1 text-[11px] font-bold">
                  {(
                    [
                      { id: "shopee", label: "Shopee BR" },
                      { id: "aliexpress", label: "AliExpress" },
                      { id: "cj", label: "CJ" },
                      { id: "1688", label: "1688" },
                      { id: "banggood", label: "Banggood" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSearchProvider(tab.id);
                        setCjSearchError("");
                        setCjResults([]);
                      }}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        searchProvider === tab.id
                          ? "bg-slate-900 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-950"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={cjQuery}
                    onChange={(e) => setCjQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleCJSearch(e);
                      }
                    }}
                    placeholder={`Buscar em ${searchProvider === "shopee" ? "Shopee Brasil (ex.: skincare, vestido, garrafa térmica...)" : searchProvider === "aliexpress" ? "AliExpress (em português)" : searchProvider === "cj" ? "CJ Dropshipping" : searchProvider === "1688" ? "1688.com" : "Banggood"}`}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCJSearch}
                  disabled={cjSearching}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {cjSearching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    `Buscar (${searchProvider.toUpperCase()})`
                  )}
                </button>
              </div>

              {cjSearchError && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                  {cjSearchError}
                </p>
              )}

              {cjResults.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {cjResults.map((prod) => {
                    const alreadyPublishedCustom = form.customSupplierProducts.some(
                      (p) => p.id.toLowerCase() === prod.id.toLowerCase()
                    );
                    const alreadyAdded =
                      alreadyPublishedCustom ||
                      form.cjCuratedPids.includes(prod.pid) ||
                      form.curatedShopeeIds.includes(prod.id.replace(/^SHP-/i, "")) ||
                      form.curatedAliExpressIds.includes(prod.id.replace(/^ALI-/i, "")) ||
                      form.curated1688Ids.includes(prod.id.replace(/^1688-/i, "")) ||
                      form.curatedBanggoodIds.includes(prod.id.replace(/^BG-/i, ""));
                    const estLucro = Math.max(
                      0,
                      prod.precoBrl - prod.pricing.custoTotalComImpostosBrl
                    );

                    return (
                      <div
                        key={prod.id}
                        className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
                      >
                        <div className="flex aspect-square w-full items-center justify-center bg-white p-2 border-b border-slate-100">
                          <img
                            src={prod.imagemPrincipal}
                            alt={prod.titulo}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="flex flex-1 flex-col p-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] text-slate-400 truncate">
                              {prod.fonte.toUpperCase()} • {prod.categoria}
                            </span>
                            <span className="text-[10px] font-bold text-amber-700 shrink-0">
                              ★ {prod.avaliacao.toFixed(1)} ({prod.totalAvaliacoes})
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 font-bold text-slate-900">
                            {prod.titulo}
                          </p>
                          <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2">
                            <div className="flex justify-between text-slate-500">
                              <span>
                                {prod.custoMoeda === "BRL" ? "Preço na Loja:" : "Custo Fábrica:"}
                              </span>
                              <strong className="text-slate-800">
                                {prod.custoMoeda === "BRL"
                                  ? formatarBRL(prod.custoOriginal ?? prod.precoBrl)
                                  : prod.custoMoeda === "CNY" && prod.custoOriginal
                                    ? `¥ ${prod.custoOriginal.toFixed(2)} (US$ ${prod.precoUsd.toFixed(2)})`
                                    : `US$ ${prod.precoUsd.toFixed(2)}`}
                              </strong>
                            </div>
                            <div className="flex justify-between text-slate-500">
                              <span>Preço Vitrine:</span>
                              <strong className="text-slate-950">
                                {formatarBRL(prod.precoBrl)}
                              </strong>
                            </div>
                            {prod.modoAfiliado && prod.comissaoEstimadaPercent ? (
                              <div className="flex justify-between text-emerald-700 font-bold">
                                <span>Comissão Afiliado:</span>
                                <span>{prod.comissaoEstimadaPercent.toFixed(1)}%</span>
                              </div>
                            ) : (
                              <div className="flex justify-between text-emerald-700 font-bold">
                                <span>Lucro Est.:</span>
                                <span>{formatarBRL(estLucro)}</span>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() =>
                              prod.fonte === "cj"
                                ? addApiResultToCurated(prod)
                                : publishApiResultToShowcase(prod)
                            }
                            className={`mt-3 w-full rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                              alreadyAdded
                                ? "bg-emerald-100 text-emerald-800 cursor-default"
                                : "bg-slate-900 text-white hover:bg-emerald-600"
                            }`}
                          >
                            {alreadyAdded
                              ? "Já publicado na Vitrine"
                              : prod.fonte === "cj"
                                ? "+ Adicionar PID à Vitrine"
                                : "+ Publicar no Topo da Vitrine"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            {/* Bloco Opcional: Captura em 1 Clique (Bookmarklet — recolhido por padrão) */}
            {showBookmarkletTools && (
            <div className="mt-4 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-amber-50/40 p-4 shadow-xs">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                    <Sparkles className="h-3 w-3" />
                    Recomendado para Shopee (Zero Digitação)
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-950">
                    Botão Mágico de Captura em 1 Clique no Navegador
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                    <strong>1.</strong> Arraste o botão dourado ao lado para a{" "}
                    <strong>barra de favoritos</strong> do Chrome/Edge (só faz isso 1 vez — aperte{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                      Ctrl+Shift+B
                    </code>{" "}
                    se a barra estiver oculta).
                    <br />
                    <strong>2.</strong> Abra qualquer produto na <strong>Shopee</strong> (ou outra
                    loja) e clique no favorito <strong>Enviar p/ LNStore</strong> — ele lê{" "}
                    <strong>foto, valor, título e descrição</strong> direto da sua tela e abre aqui
                    pronto para publicar!
                  </p>
                </div>

                <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                  <a
                    ref={bookmarkletLinkRef}
                    href="#publicar-produto-rapido"
                    onClick={(e) => {
                      e.preventDefault();
                      setQuickImportMsg(
                        "Arraste este botão com o mouse até a barra de favoritos do navegador (ou clique em 'Copiar código' para criar um favorito)."
                      );
                    }}
                    draggable
                    title="Arraste este botão para a barra de favoritos do seu navegador"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm cursor-grab active:cursor-grabbing hover:brightness-105"
                  >
                    <Bookmark className="h-4 w-4" />
                    Enviar p/ LNStore
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(bookmarkletCode);
                        setBookmarkletCopied(true);
                        setTimeout(() => setBookmarkletCopied(false), 3000);
                      } catch {
                        setBookmarkletCopied(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {bookmarkletCopied ? "Código copiado! Cole na URL do favorito" : "Copiar código (manual/celular)"}
                  </button>
                </div>
              </div>
            </div>
            )}

            {/* MODO COLAR LINK (RÁPIDO) */}
            {publishMode === "link" && (
            <div className="mt-4 rounded-2xl border border-orange-200 bg-orange-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-slate-800">
                  Cole o link do produto (Shopee, AliExpress, Banggood ou 1688):
                </label>
                <button
                  type="button"
                  onClick={() => setShowBookmarkletTools((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <Bookmark className="h-3 w-3" />
                  {showBookmarkletTools
                    ? "Ocultar favorito do navegador"
                    : "Usar favorito do navegador (outras lojas)"}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={quickImportUrl}
                  onChange={(e) => setQuickImportUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleQuickImportByLink();
                    }
                  }}
                  placeholder="https://s.shopee.com.br/... ou cole o texto completo de compartilhar da Shopee"
                  className="flex-1 rounded-xl border border-orange-200 bg-white px-3.5 py-2.5 text-xs focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleQuickImportByLink}
                  disabled={quickImporting}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-orange-700 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {quickImporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Puxando dados...
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" />
                      Puxar Dados do Link
                    </>
                  )}
                </button>
              </div>
              {quickImportMsg && (
                <p className="mt-2 text-xs font-semibold text-emerald-800">{quickImportMsg}</p>
              )}
              {quickImportErr && (
                <p className="mt-2 text-xs font-semibold text-rose-700">{quickImportErr}</p>
              )}
              {(newSupplierImage || newSupplierTitle) && (() => {
                const matchedProd = matchedExistingProductId
                  ? form.customSupplierProducts.find(
                      (p) => p.id === matchedExistingProductId
                    )
                  : null;
                return (
                  <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white p-3 border border-emerald-200 shadow-2xs">
                    <div className="flex items-center gap-3 min-w-0">
                      {newSupplierImage && (
                        <img
                          src={newSupplierImage}
                          alt="Prévia do produto"
                          className="h-16 w-16 rounded-lg object-contain bg-white shrink-0 border border-slate-200 p-0.5"
                        />
                      )}
                      <div className="min-w-0 text-xs">
                        {matchedProd && (
                          <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                            Já publicado • Atual:{" "}
                            {matchedProd.custoMoeda === "BRL"
                              ? `R$ ${matchedProd.custoOriginal.toFixed(2)}`
                              : matchedProd.custoMoeda === "CNY"
                                ? `¥ ${matchedProd.custoOriginal.toFixed(2)}`
                                : `US$ ${matchedProd.custoOriginal.toFixed(2)}`}
                          </span>
                        )}
                      <p className="font-bold text-slate-900 truncate">
                        {newSupplierTitle || "Prévia do produto"}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                        {newSupplierCurrency} {newSupplierCost} • {newSupplierCategory}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {newSupplierDesc || "Confira os campos abaixo ou publique agora em 1 clique."}
                      </p>
                    </div>
                  </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {matchedProd && (
                        <button
                          type="button"
                          onClick={handleUpdateMatchedProduct}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-sky-700 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Atualizar Preço deste Anúncio
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAddCustomSupplierProduct}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow-xs transition cursor-pointer ${
                          matchedProd
                            ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        <Plus className="h-4 w-4" />
                        {matchedProd ? "Publicar como Novo" : "Publicar na Vitrine Agora"}
                      </button>
                    </div>
                  </div>
                );
              })()}
              {(newSupplierImage || newSupplierTitle) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowExtraLinkFields((v) => !v)}
                    className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {showExtraLinkFields
                      ? "Ocultar campos extras"
                      : "Ajustar título, categoria, preço ou foto antes de publicar"}
                    {showExtraLinkFields ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewSupplierTitle("");
                      setNewSupplierImage("");
                      setNewSupplierUrl("");
                      setNewSupplierDesc("");
                      setQuickImportUrl("");
                      setQuickImportMsg("");
                      setQuickImportErr("");
                      setMatchedExistingProductId(null);
                      setShowExtraLinkFields(false);
                    }}
                    className="font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    Limpar prévia
                  </button>
                </div>
              )}
            </div>
            )}

            {(publishMode === "manual" || (publishMode === "link" && showExtraLinkFields)) && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Fornecedor
                </label>
                <select
                  value={newSupplierSource}
                  onChange={(e) => {
                    const v = e.target.value;
                    const src =
                      v === "shopee"
                        ? "shopee"
                        : v === "aliexpress"
                          ? "aliexpress"
                          : v === "admitad"
                            ? "admitad"
                            : v === "dhgate"
                              ? "dhgate"
                              : v === "1688"
                                ? "1688"
                                : "banggood";
                    setNewSupplierSource(src);
                    setNewSupplierCurrency(
                      src === "shopee" || src === "aliexpress" || src === "1688"
                        ? "BRL"
                        : "USD"
                    );
                    setNewSupplierAffiliate(
                      src === "shopee" ||
                        src === "aliexpress" ||
                        src === "admitad" ||
                        src === "dhgate"
                    );
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                >
                  <option value="shopee">Shopee Brasil</option>
                  <option value="dhgate">DHgate</option>
                  <option value="aliexpress">AliExpress</option>
                  <option value="admitad">Admitad (Geekbuying / Parceiros)</option>
                  <option value="1688">1688.com / Alibaba</option>
                  <option value="banggood">Banggood</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Título em Português *
                </label>
                <input
                  type="text"
                  value={newSupplierTitle}
                  onChange={(e) => setNewSupplierTitle(e.target.value)}
                  placeholder="Ex.: Lanterna Tática Recarregável USB-C"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Categoria
                </label>
                <select
                  value={newSupplierCategory}
                  onChange={(e) => setNewSupplierCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                >
                  {STORE_CATEGORIES.map((p) => (
                    <option key={p.id} value={p.nomePt}>
                      {p.nomePt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Moeda</label>
                <select
                  value={newSupplierCurrency}
                  onChange={(e) => {
                    const v = e.target.value;
                    setNewSupplierCurrency(v === "BRL" ? "BRL" : v === "CNY" ? "CNY" : "USD");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                >
                  <option value="BRL">BRL (R$)</option>
                  <option value="USD">USD (US$)</option>
                  <option value="CNY">CNY (¥ Yuan)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Custo ({newSupplierCurrency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={newSupplierCost}
                  onChange={(e) => setNewSupplierCost(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Foto do Produto (cole a URL, aperte Ctrl+V com um print ou envie arquivo)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={
                      newSupplierImage.startsWith("data:image/")
                        ? "(Imagem anexada pronta — clique em + Adicionar)"
                        : newSupplierImage
                    }
                    onPaste={handleImagePaste}
                    onChange={(e) => setNewSupplierImage(e.target.value)}
                    placeholder="Cole link da foto ou aperte Ctrl+V com print aqui"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  />
                  <label className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0">
                    {imageProcessing ? "..." : "Enviar Foto"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) compressImageFileToDataUrl(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Link do Produto no Fornecedor (uso interno)
                </label>
                <input
                  type="url"
                  value={newSupplierUrl}
                  onChange={(e) => setNewSupplierUrl(e.target.value)}
                  placeholder="https://www.banggood.com/... ou https://detail.1688.com/..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <input
                  type="text"
                  value={newSupplierDesc}
                  onChange={(e) => setNewSupplierDesc(e.target.value)}
                  placeholder="Descrição curta em português (opcional)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                />
              </div>

              <label className="lg:col-span-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSupplierAffiliate}
                  onChange={(e) => setNewSupplierAffiliate(e.target.checked)}
                  className="h-3.5 w-3.5 accent-orange-600"
                />
                Usar Link de Afiliado (preço direto)
              </label>

              <div>
                <button
                  type="button"
                  onClick={handleAddCustomSupplierProduct}
                  className="flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Publicar na Vitrine
                </button>
              </div>
            </div>
            )}
          </div>
        </section>

        {/* CARD 2 DA ABA VITRINE: SEUS PRODUTOS PUBLICADOS */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          <div>
            {form.customSupplierProducts.length > 0 && (
              <div ref={publishedListRef} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Seus Produtos Publicados na Vitrine ({filteredPublishedProducts.length}
                      {filteredPublishedProducts.length !== form.customSupplierProducts.length
                        ? ` de ${form.customSupplierProducts.length}`
                        : ""}
                      )
                    </h4>
                    {form.lastPriceSyncAt && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Última verificação de preços:{" "}
                        <strong>
                          {new Date(form.lastPriceSyncAt).toLocaleString("pt-BR")}
                        </strong>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      title="Quando ativado, a Vercel verifica automaticamente os preços dos anúncios ativos todo dia às 07h"
                    >
                      <input
                        type="checkbox"
                        checked={form.autoPriceSyncEnabled !== false}
                        onChange={(e) => toggleAutoPriceSync(e.target.checked)}
                        className="h-3.5 w-3.5 accent-emerald-600"
                      />
                      Auto diário (07h)
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSyncPrices()}
                      disabled={syncingPrices}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${syncingPrices ? "animate-spin" : ""}`}
                      />
                      {syncingPrices
                        ? "Verificando preços nas lojas..."
                        : "Sincronizar Preços Agora"}
                    </button>

                    {(publishedCategoryFilter !== "Todas" ||
                      publishedSearch.trim() !== "" ||
                      publishedStatusFilter !== "todos") && (
                      <button
                        type="button"
                        onClick={() => {
                          setPublishedCategoryFilter("Todas");
                          setPublishedSearch("");
                          setPublishedStatusFilter("todos");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        Limpar filtros
                      </button>
                    )}
                  </div>
                </div>

                {/* Relatório de sincronização de preços */}
                {priceSyncError && (
                  <div className="flex items-start justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <span>{priceSyncError}</span>
                    <button
                      type="button"
                      onClick={() => setPriceSyncError("")}
                      className="text-amber-600 hover:text-amber-900 cursor-pointer"
                      aria-label="Fechar aviso"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {priceSyncReport && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                        <span>
                          Verificação concluída ({priceSyncReport.totalVerificados}{" "}
                          {priceSyncReport.totalVerificados === 1 ? "item" : "itens"}):
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] text-emerald-800">
                          {priceSyncReport.atualizados} atualizado(s)
                        </span>
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] text-slate-700">
                          {priceSyncReport.semAlteracao} sem alteração
                        </span>
                        {priceSyncReport.bloqueados > 0 && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] text-amber-800">
                            {priceSyncReport.bloqueados} bloqueado(s) pela loja
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPriceSyncReport(null)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Fechar relatório de preços"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {priceSyncReport.alterados.length > 0 && (
                      <ul className="space-y-1 rounded-xl bg-white/90 p-2.5 border border-emerald-200">
                        {priceSyncReport.alterados.map((chg) => {
                          const sym =
                            chg.custoMoeda === "BRL"
                              ? "R$"
                              : chg.custoMoeda === "CNY"
                                ? "¥"
                                : "US$";
                          return (
                            <li
                              key={chg.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="font-semibold text-slate-800 truncate">
                                {chg.titulo}
                              </span>
                              <span className="font-bold text-emerald-700 shrink-0">
                                {sym} {chg.precoAnterior.toFixed(2)} → {sym}{" "}
                                {chg.precoNovo.toFixed(2)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {priceSyncReport.bloqueados > 0 && (
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        <strong>Dica para itens bloqueados:</strong> lojas como a Shopee bloqueiam
                        leituras automáticas de servidor quando a Open API não está configurada.
                        Você pode atualizar em <strong>1 clique</strong> abrindo o produto no
                        fornecedor e clicando no favorito <strong>Enviar p/ LNStore</strong> (ele
                        reconhece o anúncio e atualiza só o preço, mantendo seu link de afiliado) ou
                        cadastrar as chaves gratuitas{" "}
                        <code className="font-mono">SHOPEE_APP_ID</code> /{" "}
                        <code className="font-mono">SHOPEE_APP_SECRET</code> na Vercel para
                        sincronização 100% automática.
                      </p>
                    )}
                  </div>
                )}

                {/* Barra de filtros por categoria, busca e status */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={publishedSearch}
                        onChange={(e) => setPublishedSearch(e.target.value)}
                        placeholder="Filtrar anúncios por título, SKU ou fornecedor..."
                        className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <Filter className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <select
                          value={publishedCategoryFilter}
                          onChange={(e) => setPublishedCategoryFilter(e.target.value)}
                          aria-label="Filtrar anúncios publicados por categoria"
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
                        >
                          {publishedCategories.map((cat) => {
                            const count =
                              cat === "Todas"
                                ? form.customSupplierProducts.length
                                : publishedCategoryCounts[cat] ?? 0;
                            return (
                              <option key={cat} value={cat}>
                                {cat === "Todas"
                                  ? `Todas as categorias (${count})`
                                  : `${cat} (${count})`}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <select
                        value={publishedStatusFilter}
                        onChange={(e) =>
                          setPublishedStatusFilter(
                            e.target.value === "ativos"
                              ? "ativos"
                              : e.target.value === "pausados"
                                ? "pausados"
                                : "todos"
                          )
                        }
                        aria-label="Filtrar por status do anúncio"
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="todos">Todos os status</option>
                        <option value="ativos">Ativos na vitrine</option>
                        <option value="pausados">Pausados</option>
                      </select>
                    </div>
                  </div>

                  {/* Pills rápidas de categorias */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {publishedCategories.map((cat) => {
                      const active = publishedCategoryFilter === cat;
                      const count =
                        cat === "Todas"
                          ? form.customSupplierProducts.length
                          : publishedCategoryCounts[cat] ?? 0;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPublishedCategoryFilter(cat)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                            active
                              ? "bg-slate-900 text-white shadow-2xs"
                              : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                          }`}
                        >
                          <span>{cat}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                              active
                                ? "bg-white/20 text-white"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredPublishedProducts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                    <p className="font-semibold text-slate-700">
                      Nenhum anúncio encontrado com os filtros selecionados.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPublishedCategoryFilter("Todas");
                        setPublishedSearch("");
                        setPublishedStatusFilter("todos");
                      }}
                      className="mt-2.5 inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
                    >
                      Mostrar todos os anúncios
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredPublishedProducts.map((item) => (
                      <div
                        key={item.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs transition ${
                          item.ativo === false
                            ? "border-amber-200 bg-amber-50/40 opacity-85"
                            : "border-slate-200 bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={item.imagem}
                        alt={item.titulo}
                        className="h-12 w-12 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                            {item.fornecedorLabel ||
                              (item.fonte === "shopee"
                                ? "Shopee BR"
                                : item.fonte === "dhgate"
                                  ? "DHgate"
                                  : item.fonte === "aliexpress"
                                    ? "AliExpress"
                                    : item.fonte === "admitad"
                                      ? "Admitad"
                                      : item.fonte === "1688"
                                        ? "Alibaba / 1688"
                                        : "Banggood")}
                          </span>
                          {item.ativo === false && (
                            <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Pausado
                            </span>
                          )}
                          {item.ultimoStatusPreco === "atualizado" && item.precoAnterior && (
                            <span
                              className="rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                              title={
                                item.ultimaVerificacaoPreco
                                  ? `Atualizado em ${new Date(item.ultimaVerificacaoPreco).toLocaleString("pt-BR")}`
                                  : undefined
                              }
                            >
                              Preço atualizado (era{" "}
                              {item.custoMoeda === "BRL"
                                ? `R$ ${item.precoAnterior.toFixed(2)}`
                                : item.custoMoeda === "CNY"
                                  ? `¥ ${item.precoAnterior.toFixed(2)}`
                                  : `US$ ${item.precoAnterior.toFixed(2)}`}
                              )
                            </span>
                          )}
                          {item.ultimoStatusPreco === "bloqueado" && (
                            <span
                              className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                              title={item.ultimoErroPreco || "A loja bloqueou leitura automática pelo servidor."}
                            >
                              Bloqueado pela loja
                            </span>
                          )}
                          <span className="font-bold text-slate-900 truncate">{item.titulo}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                          <select
                            value={item.categoria}
                            onChange={(e) => updateCustomSupplierCategory(item.id, e.target.value)}
                            aria-label={`Alterar categoria de ${item.titulo}`}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                          >
                            {!STORE_CATEGORIES.some((p) => p.nomePt === item.categoria) && (
                              <option value={item.categoria}>{item.categoria}</option>
                            )}
                            {STORE_CATEGORIES.map((p) => (
                              <option key={p.id} value={p.nomePt}>
                                {p.nomePt}
                              </option>
                            ))}
                          </select>
                          <span>•</span>
                          <strong>
                            {item.custoMoeda === "BRL"
                              ? `R$ ${item.custoOriginal.toFixed(2)}`
                              : item.custoMoeda === "CNY"
                                ? `¥ ${item.custoOriginal.toFixed(2)}`
                                : `US$ ${item.custoOriginal.toFixed(2)}`}
                          </strong>
                          <span>
                            {item.modoAfiliado ? "(Link Afiliado • preço direto)" : "(Revenda)"}
                          </span>
                          <span>•</span>
                          <Link
                            href={`/produto/${encodeURIComponent(item.id)}`}
                            target="_blank"
                            className="font-semibold text-sky-700 underline"
                          >
                            Ver na vitrine
                          </Link>
                          {item.fornecedorUrl && (
                            <>
                              <span>•</span>
                              <a
                                href={item.fornecedorUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-700 underline"
                              >
                                Abrir no fornecedor
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.fornecedorUrl && (
                        <button
                          type="button"
                          onClick={() => handleSyncPrices(item.id)}
                          disabled={syncingProductId === item.id || syncingPrices}
                          className="rounded-xl border border-sky-200 bg-sky-50 p-2 text-sky-700 transition hover:bg-sky-600 hover:text-white disabled:opacity-50 cursor-pointer"
                          title="Verificar preço atual na loja"
                          aria-label={`Verificar preço de ${item.titulo}`}
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${
                              syncingProductId === item.id ? "animate-spin" : ""
                            }`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditProductModal(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-600 hover:text-white cursor-pointer"
                        aria-label={`Editar ${item.titulo}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCustomSupplierActive(item.id)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                        title={
                          item.ativo === false
                            ? "Ativar anúncio na vitrine"
                            : "Pausar anúncio (ocultar da vitrine)"
                        }
                        aria-label={
                          item.ativo === false
                            ? `Ativar ${item.titulo}`
                            : `Pausar ${item.titulo}`
                        }
                      >
                        {item.ativo === false ? (
                          <Eye className="h-4 w-4" />
                        ) : (
                          <EyeOff className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCustomSupplierProduct(item.id)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Remover anúncio"
                        aria-label={`Remover ${item.titulo}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
                  </div>
                )}
              </div>
            )}
            {form.customSupplierProducts.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
                <p className="font-bold text-slate-700">
                  Nenhum anúncio publicado manualmente ainda.
                </p>
                <p className="mt-1">
                  Cole um link da Shopee acima ou use a aba <strong>Buscar na Shopee (API)</strong>{" "}
                  para publicar seu primeiro produto no topo da vitrine!
                </p>
              </div>
            )}
          </div>
        </section>
        </>
        )}

        {/* Botão de salvar no rodapé (nas abas de configurações) */}
        {activeTab !== "vitrine" && (
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salvar Todas as Configurações
            </button>
          </div>
        )}
      </form>

      {/* MODAL DE EDIÇÃO DE ANÚNCIO PUBLICADO */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-editar-anuncio-titulo"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditProductModal();
          }}
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                  <Pencil className="h-5 w-5" />
                </div>
                <div>
                  <h3
                    id="modal-editar-anuncio-titulo"
                    className="text-base font-extrabold text-slate-950"
                  >
                    Editar Anúncio da Vitrine
                  </h3>
                  <p className="text-xs text-slate-500">
                    SKU: <span className="font-mono font-semibold">{editingProduct.sku}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeEditProductModal}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar janela de edição"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Prévia visual */}
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                <img
                  src={editingProduct.imagem || "/images/products/suporte-magnetico.jpg"}
                  alt={editingProduct.titulo || "Prévia"}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0 text-xs">
                <p className="font-bold text-slate-900 line-clamp-2">
                  {editingProduct.titulo || "Sem título"}
                </p>
                <p className="mt-1 font-semibold text-emerald-700">
                  {editingProduct.custoMoeda === "BRL"
                    ? `R$ ${editCostInput || "0"}`
                    : editingProduct.custoMoeda === "CNY"
                      ? `¥ ${editCostInput || "0"}`
                      : `US$ ${editCostInput || "0"}`}{" "}
                  • {editingProduct.categoria}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  As alterações são publicadas na vitrine assim que você clicar em Salvar.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Título do Produto *
                </label>
                <input
                  type="text"
                  value={editingProduct.titulo}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, titulo: e.target.value })
                  }
                  placeholder="Nome completo do produto"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Categoria
                </label>
                <select
                  value={editingProduct.categoria}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, categoria: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  {!STORE_CATEGORIES.some(
                    (p) => p.nomePt === editingProduct.categoria
                  ) && (
                    <option value={editingProduct.categoria}>
                      {editingProduct.categoria}
                    </option>
                  )}
                  {STORE_CATEGORIES.map((p) => (
                    <option key={p.id} value={p.nomePt}>
                      {p.nomePt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Fornecedor
                </label>
                <select
                  value={editingProduct.fonte}
                  onChange={(e) => {
                    const v = e.target.value;
                    const fonte: CustomSupplierProduct["fonte"] =
                      v === "shopee"
                        ? "shopee"
                        : v === "dhgate"
                          ? "dhgate"
                          : v === "aliexpress"
                            ? "aliexpress"
                            : v === "admitad"
                              ? "admitad"
                              : v === "1688"
                                ? "1688"
                                : "banggood";
                    setEditingProduct({ ...editingProduct, fonte });
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                >
                  <option value="shopee">Shopee Brasil</option>
                  <option value="dhgate">DHgate</option>
                  <option value="aliexpress">AliExpress</option>
                  <option value="admitad">Admitad</option>
                  <option value="1688">1688.com / Alibaba</option>
                  <option value="banggood">Banggood</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Moeda
                  </label>
                  <select
                    value={editingProduct.custoMoeda}
                    onChange={(e) => {
                      const v = e.target.value;
                      setEditingProduct({
                        ...editingProduct,
                        custoMoeda:
                          v === "BRL" ? "BRL" : v === "CNY" ? "CNY" : "USD",
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  >
                    <option value="BRL">BRL (R$)</option>
                    <option value="USD">USD (US$)</option>
                    <option value="CNY">CNY (¥)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Preço / Custo ({editingProduct.custoMoeda}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editCostInput}
                    onChange={(e) => setEditCostInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Prazo de Entrega
                </label>
                <input
                  type="text"
                  value={editingProduct.prazoEntrega}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      prazoEntrega: e.target.value,
                    })
                  }
                  placeholder="Ex.: 5 a 14 dias úteis"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Foto do Produto (URL, Ctrl+V com print ou enviar arquivo)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={
                      editingProduct.imagem.startsWith("data:image/")
                        ? ""
                        : editingProduct.imagem
                    }
                    onPaste={handleEditImagePaste}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      if (!nextVal && editingProduct.imagem.startsWith("data:image/")) {
                        return;
                      }
                      setEditingProduct({ ...editingProduct, imagem: nextVal });
                    }}
                    placeholder={
                      editingProduct.imagem.startsWith("data:image/")
                        ? "Imagem anexada pronta — cole nova URL ou aperte Ctrl+V para trocar"
                        : "https://... ou aperte Ctrl+V com um print"
                    }
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  <label className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0">
                    {editImageProcessing ? "..." : "Trocar Foto"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) compressEditImageFileToDataUrl(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Link do Produto / Link de Afiliado
                </label>
                <input
                  type="url"
                  value={editingProduct.fornecedorUrl}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      fornecedorUrl: e.target.value,
                    })
                  }
                  placeholder="https://s.shopee.com.br/... ou link do fornecedor"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Descrição em Português
                </label>
                <textarea
                  rows={3}
                  value={editingProduct.descricao}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, descricao: e.target.value })
                  }
                  placeholder="Descreva os principais benefícios e detalhes do produto..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingProduct.modoAfiliado)}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      modoAfiliado: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-orange-600"
                />
                Usar Link de Afiliado (preço direto)
              </label>

              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProduct.ativo !== false}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, ativo: e.target.checked })
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                Anúncio ativo e visível na vitrine
              </label>
            </div>

            {editError && (
              <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {editError}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={closeEditProductModal}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEditedProduct}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Salvar Alterações do Anúncio
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
