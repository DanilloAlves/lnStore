"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
  Zap,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import type {
  FreightOption,
  Product,
  ProductVariant,
  PublicPaymentOptions,
} from "@/lib/types";
import { criarLinkWhatsApp, formatarBRL, formatarCEP, validarCEP } from "@/lib/validators";

interface ProductDetailClientProps {
  product: Product;
  paymentOptions: PublicPaymentOptions;
}

export function ProductDetailClient({
  product,
  paymentOptions,
}: ProductDetailClientProps) {
  const router = useRouter();
  const { addItem } = useCart();

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(product.variantes[0]);
  const [selectedImage, setSelectedImage] = useState<string>(
    product.variantes[0]?.imagem || product.imagemPrincipal
  );
  const [quantidade, setQuantidade] = useState(1);

  // Simulador de frete
  const [cep, setCep] = useState("");
  const [freightLoading, setFreightLoading] = useState(false);
  const [freightError, setFreightError] = useState("");
  const [freightOptions, setFreightOptions] = useState<FreightOption[]>([]);

  // Accordion transparência de preço (USD -> BRL + Impostos)
  const [showPricingDetails, setShowPricingDetails] = useState(false);

  const handleVariantChange = (variant: ProductVariant) => {
    setSelectedVariant(variant);
    if (variant.imagem) setSelectedImage(variant.imagem);
  };

  const buildCartItem = () => ({
    productId: product.id,
    pid: product.pid,
    vid: selectedVariant.vid,
    sku: selectedVariant.sku,
    titulo: product.titulo,
    varianteNome: selectedVariant.nome,
    imagem: selectedVariant.imagem || product.imagemPrincipal,
    precoBrl: selectedVariant.precoBrl,
    precoUsd: selectedVariant.precoUsd,
    quantidade,
    fonte: product.fonte,
  });

  const handleAddToCart = () => {
    addItem(buildCartItem(), true);
  };

  const handleBuyNow = () => {
    addItem(buildCartItem(), false);
    router.push("/checkout");
  };

  const handleCalculateFreight = async (e: React.FormEvent) => {
    e.preventDefault();
    setFreightError("");
    if (!validarCEP(cep)) {
      setFreightError("Digite um CEP válido com 8 dígitos.");
      return;
    }

    setFreightLoading(true);
    try {
      const resp = await fetch("/api/frete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cep,
          subtotalBrl: selectedVariant.precoBrl * quantidade,
          itens: [
            {
              vid: selectedVariant.vid,
              quantity: quantidade,
              fonte: product.fonte,
            },
          ],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFreightError(data.error || "Não foi possível calcular o frete.");
        return;
      }
      setFreightOptions(data.opcoes || []);
    } catch {
      setFreightError("Erro de conexão ao consultar o frete.");
    } finally {
      setFreightLoading(false);
    }
  };

  const pricing = selectedVariant.pricing;
  const msgWhats = `Olá! Tenho interesse no produto *${product.titulo}* (Opção: ${selectedVariant.nome} • SKU: ${selectedVariant.sku}) por ${formatarBRL(selectedVariant.precoBrl)}. Poderia me tirar uma dúvida?`;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link
        href="/#vitrine"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" />
        Voltar para a Vitrine
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-12">
        {/* Galeria */}
        <div className="lg:col-span-6 space-y-3">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
            <img
              src={selectedImage}
              alt={product.titulo}
              className="aspect-[4/3] w-full object-cover"
            />
          </div>

          {product.galeria.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {product.galeria.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImage(imgUrl)}
                  className={`h-18 w-24 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer ${
                    selectedImage === imgUrl ? "border-emerald-600" : "border-slate-200"
                  }`}
                >
                  <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Especificações */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-bold text-slate-900">Descrição e Especificações</h2>
            <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
              {product.descricaoCompleta}
            </p>
            <ul className="mt-4 space-y-2">
              {product.especificacoes.map((spec, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                  <Check className="mt-0.5 h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{spec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Informações de compra */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                {product.categoria}
              </span>
              <span className="text-xs font-semibold text-slate-500">SKU: {selectedVariant.sku}</span>
            </div>

            <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 leading-tight">
              {product.titulo}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {product.avaliacao.toFixed(1)} ({product.totalAvaliacoes} avaliações)
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <Check className="h-4 w-4" />
                {selectedVariant.estoque > 0
                  ? `${selectedVariant.estoque} un. em estoque no fornecedor`
                  : "Consulte disponibilidade"}
              </span>
            </div>

            {/* Preço */}
            <div className="mt-6 rounded-2xl bg-slate-50 p-5 border border-slate-100">
              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
                  {formatarBRL(selectedVariant.precoBrl)}
                </span>
                <span className="text-sm text-slate-400 line-through">
                  {formatarBRL(pricing.precoOriginalBrl)}
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                No Pix{paymentOptions.pixDiscountPercent > 0 ? ` com ${paymentOptions.pixDiscountPercent}% OFF` : ""} • Impostos inclusos • Prazo: {product.prazoEntrega}
              </p>
              {paymentOptions.creditCardEnabled && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <CreditCard className="h-4 w-4 shrink-0 text-sky-600" />
                  Ou em até <strong>{paymentOptions.maxInstallments}x de {formatarBRL(selectedVariant.precoBrl / paymentOptions.maxInstallments)}</strong> no cartão de crédito (Mercado Pago)
                </p>
              )}

              {/* Composição transparente do preço (Calculadora Brasil) */}
              <button
                type="button"
                onClick={() => setShowPricingDetails((v) => !v)}
                className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5" />
                Ver composição de câmbio e impostos inclusos
                {showPricingDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showPricingDetails && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600 space-y-1.5">
                  <div className="flex justify-between">
                    <span>Custo fornecedor CJ (USD)</span>
                    <strong className="text-slate-800">US$ {pricing.custoProdutoUsd.toFixed(2)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Cotação aplicada</span>
                    <strong className="text-slate-800">R$ {pricing.cotacaoUsdBrl.toFixed(2)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Impostos estimados (II + ICMS Remessa Conforme)</span>
                    <strong className="text-emerald-700">
                      {formatarBRL(pricing.impostosTotaisBrl)} (Inclusos)
                    </strong>
                  </div>
                </div>
              )}
            </div>

            {/* Variantes */}
            {product.variantes.length > 0 && (
              <div className="mt-6">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Escolha a opção:
                </label>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {product.variantes.map((variant) => {
                    const active = selectedVariant.id === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => handleVariantChange(variant)}
                        className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                        }`}
                      >
                        <span>{variant.nome}</span>
                        <span className={`ml-2 ${active ? "text-emerald-300" : "text-slate-500"}`}>
                          {formatarBRL(variant.precoBrl)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantidade + CTAs */}
            {product.modoAfiliado && product.linkAfiliado ? (
              <div className="mt-6 space-y-3">
                <a
                  href={product.linkAfiliado}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700"
                >
                  Comprar na {product.fornecedorNome || "Loja Parceira"} (Preço Promocional)
                  <ExternalLink className="h-4 w-4" />
                </a>
                <a
                  href={criarLinkWhatsApp(msgWhats)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" />
                  Tirar Dúvida no WhatsApp
                </a>
              </div>
            ) : (
              <>
                <div className="mt-6 flex items-center gap-3">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                      className="px-3.5 py-3 text-sm font-bold text-slate-700 hover:text-slate-950 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="min-w-8 text-center text-sm font-bold text-slate-950">
                      {quantidade}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.min(10, q + 1))}
                      className="px-3.5 py-3 text-sm font-bold text-slate-700 hover:text-slate-950 cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer"
                  >
                    <Zap className="h-4 w-4" />
                    Comprar Agora (Pix ou Cartão)
                  </button>
                </div>

                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    Adicionar ao Carrinho
                  </button>

                  <a
                    href={criarLinkWhatsApp(msgWhats)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Tirar Dúvida no WhatsApp
                  </a>
                </div>
              </>
            )}

            {/* Calculadora de frete por CEP */}
            <div className="mt-7 border-t border-slate-100 pt-6">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800">
                <Truck className="h-4 w-4 text-emerald-600" />
                Calcular Frete e Prazo (CJ Brasil)
              </h3>
              <form onSubmit={handleCalculateFreight} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={cep}
                  onChange={(e) => setCep(formatarCEP(e.target.value))}
                  placeholder="Digite seu CEP (ex.: 50010-000)"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={freightLoading}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {freightLoading ? "Calculando..." : "Calcular"}
                </button>
              </form>

              {freightError && (
                <p className="mt-2 text-xs font-medium text-rose-600">{freightError}</p>
              )}

              {freightOptions.length > 0 && (
                <div className="mt-3 space-y-2">
                  {freightOptions.map((opt) => (
                    <div
                      key={opt.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{opt.nome}</p>
                        <p className="text-slate-500">Prazo estimado: {opt.prazoDias}</p>
                      </div>
                      <span
                        className={`font-extrabold ${
                          opt.gratis ? "text-emerald-700" : "text-slate-900"
                        }`}
                      >
                        {opt.gratis ? "GRÁTIS" : formatarBRL(opt.valorBrl)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
