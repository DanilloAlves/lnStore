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
  Pencil,
  ShieldCheck,
  ShoppingBag,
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
  canEdit?: boolean;
}

export function ProductDetailClient({
  product,
  paymentOptions,
  canEdit = false,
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/#vitrine"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6e4b3c] hover:text-[#3b2117]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para a Vitrine
        </Link>

        {canEdit && (
          <Link
            href={`/admin?edit=${encodeURIComponent(product.id)}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4a36e] bg-[#faf0ea] px-3 py-1.5 text-xs font-bold text-[#3b2117] transition hover:bg-[#3b2117] hover:text-[#fdf8f5]"
          >
            <Pencil className="h-3.5 w-3.5" />
            Editar anúncio
          </Link>
        )}
      </div>

      <div className="mt-6 grid gap-10 lg:grid-cols-12">
        {/* Galeria */}
        <div className="lg:col-span-6 space-y-3">
          <div className="overflow-hidden rounded-3xl border border-[#ead6ca] bg-white p-3 shadow-2xs">
            <img
              src={selectedImage}
              alt={product.titulo}
              className="aspect-square w-full object-contain"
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
                    selectedImage === imgUrl ? "border-[#b57e48]" : "border-[#ead6ca]"
                  }`}
                >
                  <img src={imgUrl} alt="" className="h-full w-full object-contain bg-white p-0.5" />
                </button>
              ))}
            </div>
          )}

          {/* Especificações */}
          <div className="rounded-2xl border border-[#ead6ca] bg-white p-6">
            <h2 className="font-serif-brand text-base font-bold text-[#3b2117]">
              Descrição e Especificações
            </h2>
            <p className="mt-2.5 text-sm text-[#6e4b3c] leading-relaxed">
              {product.descricaoCompleta}
            </p>
            <ul className="mt-4 space-y-2">
              {product.especificacoes.map((spec, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-[#6e4b3c]">
                  <Check className="mt-0.5 h-4 w-4 text-[#b57e48] shrink-0" />
                  <span>{spec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Informações de compra */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-[#ead6ca] bg-white p-6 sm:p-8 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-[#faf0ea] border border-[#dfbfb0] px-3 py-1 text-xs font-bold text-[#8c5a2b]">
                {product.categoria}
              </span>
              <span className="text-xs font-semibold text-[#8c634f]">SKU: {selectedVariant.sku}</span>
            </div>

            <h1 className="font-serif-brand mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#3b2117] leading-tight">
              {product.titulo}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#6e4b3c]">
              <span className="inline-flex items-center gap-1 font-bold text-[#3b2117]">
                <Star className="h-4 w-4 fill-[#d4a36e] text-[#d4a36e]" />
                {product.avaliacao.toFixed(1)} ({product.totalAvaliacoes} avaliações)
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#8c5a2b]">
                <Check className="h-4 w-4" />
                {selectedVariant.estoque > 0
                  ? `${selectedVariant.estoque} un. disponíveis`
                  : "Consulte disponibilidade"}
              </span>
            </div>

            {/* Preço */}
            <div className="mt-6 rounded-2xl border border-[#f2e2d8] bg-[#fdf8f5] p-5">
              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#3b2117]">
                  {formatarBRL(selectedVariant.precoBrl)}
                </span>
                <span className="text-sm text-[#a58677] line-through">
                  {formatarBRL(pricing.precoOriginalBrl)}
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#8c5a2b]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#b57e48]" />
                {product.modoAfiliado
                  ? `Oferta verificada pela curadoria LNStore • Prazo: ${product.prazoEntrega}`
                  : `No Pix${paymentOptions.pixDiscountPercent > 0 ? ` com ${paymentOptions.pixDiscountPercent}% OFF` : ""} • Impostos inclusos • Prazo: ${product.prazoEntrega}`}
              </p>
              {!product.modoAfiliado && paymentOptions.creditCardEnabled && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#6e4b3c]">
                  <CreditCard className="h-4 w-4 shrink-0 text-[#b57e48]" />
                  Ou em até{" "}
                  <strong>
                    {paymentOptions.maxInstallments}x de{" "}
                    {formatarBRL(selectedVariant.precoBrl / paymentOptions.maxInstallments)}
                  </strong>{" "}
                  no cartão de crédito (Mercado Pago)
                </p>
              )}

              {/* Composição transparente do preço */}
              {!product.modoAfiliado && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPricingDetails((v) => !v)}
                    className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7d5847] hover:text-[#3b2117] cursor-pointer"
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
                    <div className="mt-3 rounded-xl border border-[#ead6ca] bg-white p-3.5 text-xs text-[#6e4b3c] space-y-1.5">
                      <div className="flex justify-between">
                        <span>Custo fornecedor (USD)</span>
                        <strong className="text-[#3b2117]">
                          US$ {pricing.custoProdutoUsd.toFixed(2)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Cotação aplicada</span>
                        <strong className="text-[#3b2117]">
                          R$ {pricing.cotacaoUsdBrl.toFixed(2)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Impostos estimados (II + ICMS Remessa Conforme)</span>
                        <strong className="text-[#8c5a2b]">
                          {formatarBRL(pricing.impostosTotaisBrl)} (Inclusos)
                        </strong>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Variantes */}
            {product.variantes.length > 0 && (
              <div className="mt-6">
                <label className="text-xs font-bold uppercase tracking-wider text-[#6e4b3c]">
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
                            ? "border-[#3b2117] bg-[#3b2117] text-[#fdf8f5] shadow-xs"
                            : "border-[#ead6ca] bg-white text-[#6e4b3c] hover:border-[#b57e48]"
                        }`}
                      >
                        <span>{variant.nome}</span>
                        <span className={`ml-2 ${active ? "text-[#e7be8a]" : "text-[#8c634f]"}`}>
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
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:brightness-105"
                >
                  Aproveitar Oferta Promocional
                  <ExternalLink className="h-4 w-4" />
                </a>
                <a
                  href={criarLinkWhatsApp(msgWhats)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#dfbfb0] bg-[#faf0ea] px-4 py-3 text-xs font-bold text-[#3b2117] transition hover:bg-[#f2d6c7]"
                >
                  <MessageCircle className="h-4 w-4 text-[#b57e48]" />
                  Tirar Dúvida no WhatsApp
                </a>
              </div>
            ) : (
              <>
                <div className="mt-6 flex items-center gap-3">
                  <div className="inline-flex items-center rounded-xl border border-[#ead6ca] bg-[#fdf8f5]">
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                      className="px-3.5 py-3 text-sm font-bold text-[#6e4b3c] hover:text-[#3b2117] cursor-pointer"
                    >
                      −
                    </button>
                    <span className="min-w-8 text-center text-sm font-bold text-[#3b2117]">
                      {quantidade}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.min(10, q + 1))}
                      className="px-3.5 py-3 text-sm font-bold text-[#6e4b3c] hover:text-[#3b2117] cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:brightness-105 cursor-pointer"
                  >
                    <Zap className="h-4 w-4" />
                    Comprar Agora (Pix ou Cartão)
                  </button>
                </div>

                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3b2117] px-4 py-3 text-xs font-bold text-[#fdf8f5] transition hover:bg-[#543022] cursor-pointer"
                  >
                    <ShoppingBag className="h-4 w-4 text-[#e7be8a]" />
                    Adicionar à Sacola
                  </button>

                  <a
                    href={criarLinkWhatsApp(msgWhats)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfbfb0] bg-[#faf0ea] px-4 py-3 text-xs font-bold text-[#3b2117] transition hover:bg-[#f2d6c7]"
                  >
                    <MessageCircle className="h-4 w-4 text-[#b57e48]" />
                    Tirar Dúvida no WhatsApp
                  </a>
                </div>
              </>
            )}

            {/* Calculadora de frete por CEP */}
            <div className="mt-7 border-t border-[#f2e2d8] pt-6">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#3b2117]">
                <Truck className="h-4 w-4 text-[#b57e48]" />
                Calcular Frete e Prazo
              </h3>
              <form onSubmit={handleCalculateFreight} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={cep}
                  onChange={(e) => setCep(formatarCEP(e.target.value))}
                  placeholder="Digite seu CEP (ex.: 50010-000)"
                  className="flex-1 rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3.5 py-2.5 text-sm text-[#3b2117] focus:border-[#b57e48] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={freightLoading}
                  className="rounded-xl bg-[#3b2117] px-4 py-2.5 text-xs font-bold text-[#fdf8f5] hover:bg-[#543022] disabled:opacity-60 cursor-pointer"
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
                      className="flex items-center justify-between rounded-xl border border-[#ead6ca] bg-[#fdf8f5] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#3b2117]">{opt.nome}</p>
                        <p className="text-[#7d5847]">Prazo estimado: {opt.prazoDias}</p>
                      </div>
                      <span
                        className={`font-extrabold ${
                          opt.gratis ? "text-[#986432]" : "text-[#3b2117]"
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
