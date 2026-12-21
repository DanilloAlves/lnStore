"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  MessageCircle,
  PackageSearch,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { PUBLIC_CONFIG } from "@/lib/config";
import type {
  CheckoutCustomer,
  FreightOption,
  OrderRecord,
  PaymentMethod,
  PublicPaymentOptions,
} from "@/lib/types";
import {
  apenasDigitos,
  criarLinkWhatsApp,
  formatarBRL,
  formatarCEP,
  formatarCPF,
  formatarTelefoneBR,
  validarCEP,
  validarCPF,
} from "@/lib/validators";

const INITIAL_CUSTOMER: CheckoutCustomer = {
  nomeCompleto: "",
  email: "",
  whatsapp: "",
  cpf: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};

interface CheckoutClientProps {
  paymentOptions: PublicPaymentOptions;
  freeShippingThresholdBrl: number;
}

export function CheckoutClient({
  paymentOptions,
  freeShippingThresholdBrl,
}: CheckoutClientProps) {
  const { items, subtotalBrl, clearCart } = useCart();

  const [customer, setCustomer] = useState<CheckoutCustomer>(INITIAL_CUSTOMER);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [cepLoading, setCepLoading] = useState(false);
  const [freightLoading, setFreightLoading] = useState(false);
  const [freightOptions, setFreightOptions] = useState<FreightOption[]>([]);
  const [selectedFreight, setSelectedFreight] = useState<FreightOption | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  const updateField = (field: keyof CheckoutCustomer, value: string) => {
    setCustomer((prev) => ({ ...prev, [field]: value }));
  };

  const fetchFreightForCep = async (cepValue: string) => {
    if (!validarCEP(cepValue) || items.length === 0) return;
    setFreightLoading(true);
    try {
      const resp = await fetch("/api/frete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cep: cepValue,
          subtotalBrl,
          itens: items.map((i) => ({
            vid: i.vid,
            quantity: i.quantidade,
            fonte: i.fonte,
          })),
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const opts: FreightOption[] = data.opcoes || [];
        setFreightOptions(opts);
        if (opts.length > 0) {
          setSelectedFreight(opts[0]);
        }
      }
    } finally {
      setFreightLoading(false);
    }
  };

  // Busca automática de endereço (ViaCEP) + cálculo de frete CJ ao completar 8 dígitos
  useEffect(() => {
    const digits = apenasDigitos(customer.cep);
    if (digits.length !== 8) return;

    let cancelled = false;
    (async () => {
      setCepLoading(true);
      try {
        const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (resp.ok) {
          const data = await resp.json();
          if (!cancelled && !data.erro) {
            setCustomer((prev) => ({
              ...prev,
              rua: data.logradouro || prev.rua,
              bairro: data.bairro || prev.bairro,
              cidade: data.localidade || prev.cidade,
              estado: data.uf || prev.estado,
            }));
          }
        }
      } catch {
        // Permite preenchimento manual caso ViaCEP esteja indisponível
      } finally {
        if (!cancelled) setCepLoading(false);
      }

      if (!cancelled) {
        await fetchFreightForCep(digits);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer.cep]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (items.length === 0) {
      setErrorMsg("Seu carrinho está vazio.");
      return;
    }

    if (!validarCPF(customer.cpf)) {
      setErrorMsg("Informe um CPF válido (obrigatório para envio internacional no Brasil).");
      return;
    }

    if (!validarCEP(customer.cep)) {
      setErrorMsg("Informe um CEP válido com 8 dígitos.");
      return;
    }

    const freteFinal: FreightOption = selectedFreight || {
      id: "cjpacket-br-standard",
      nome:
        subtotalBrl >= freeShippingThresholdBrl
          ? "CJPacket Brasil Standard (Frete Grátis)"
          : "CJPacket Brasil Standard",
      transportadoraCJ: "CJPacket Ordinary",
      prazoDias: "14 a 24 dias corridos",
      valorUsd: subtotalBrl >= freeShippingThresholdBrl ? 0 : 3.4,
      valorBrl: subtotalBrl >= freeShippingThresholdBrl ? 0 : 19.9,
      gratis: subtotalBrl >= freeShippingThresholdBrl,
      fonte: "demo",
    };

    setSubmitting(true);
    try {
      const resp = await fetch("/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cliente: customer,
          itens: items,
          frete: freteFinal,
          metodoPagamento: paymentMethod,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || "Não foi possível gerar seu pedido.");
        return;
      }

      const pedido: OrderRecord = data.pedido;
      clearCart();

      if (pedido.metodoPagamento === "credit_card" && pedido.mercadoPagoInitPoint) {
        window.location.href = pedido.mercadoPagoInitPoint;
        return;
      }

      setCreatedOrder(pedido);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErrorMsg("Erro de rede ao gerar pedido. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPix = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      setCopiedPix(false);
    }
  };

  // === ETAPA 2: PEDIDO GERADO + QR CODE PIX + WHATSAPP ===
  if (createdOrder) {
    const itensTexto = createdOrder.itens
      .map(
        (i) =>
          `• ${i.quantidade}x ${i.titulo} (${i.varianteNome} / ${i.sku}) - ${formatarBRL(i.precoBrl * i.quantidade)}`
      )
      .join("\n");

    const msgComprovante =
      `Olá! Acabei de realizar o pagamento via Pix na *${PUBLIC_CONFIG.storeName}*:\n\n` +
      `*Pedido:* ${createdOrder.orderNumber}\n` +
      `*Valor Total:* ${formatarBRL(createdOrder.totalBrl)}\n` +
      `*Frete:* ${createdOrder.freteSelecionado.nome}\n\n` +
      `*Itens:*\n${itensTexto}\n\n` +
      `*Destinatário:* ${createdOrder.cliente.nomeCompleto}\n` +
      `*CPF:* ${createdOrder.cliente.cpf}\n` +
      `*Endereço:* ${createdOrder.cliente.rua}, ${createdOrder.cliente.numero}${createdOrder.cliente.complemento ? ` (${createdOrder.cliente.complemento})` : ""} - ${createdOrder.cliente.bairro}, ${createdOrder.cliente.cidade}/${createdOrder.cliente.estado} - CEP ${createdOrder.cliente.cep}\n\n` +
      `Segue o comprovante do Pix abaixo!`;

    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="rounded-3xl border border-emerald-200 bg-white p-6 sm:p-10 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Pedido gerado com sucesso
                </p>
                <h1 className="text-2xl font-extrabold text-slate-950">
                  Pedido {createdOrder.orderNumber}
                </h1>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Total a pagar no Pix</p>
              <p className="text-3xl font-extrabold text-emerald-700">
                {formatarBRL(createdOrder.totalBrl)}
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-8 md:grid-cols-12">
            {/* QR Code Pix */}
            <div className="md:col-span-5 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <QrCode className="h-4 w-4 text-emerald-600" />
                Escaneie com o app do banco
              </span>
              <div className="mt-4 rounded-2xl bg-white p-3 shadow-xs border border-slate-200">
                <img
                  src={createdOrder.pixQrCodeDataUrl}
                  alt={`QR Code Pix do pedido ${createdOrder.orderNumber}`}
                  className="h-56 w-56"
                />
              </div>
              <p className="mt-3 text-xs text-slate-600">
                Recebedor: <strong>{PUBLIC_CONFIG.pixReceiverName}</strong>
                <br />
                Chave Pix: <span className="font-mono">{PUBLIC_CONFIG.pixKey}</span>
              </p>
            </div>

            {/* Copia e cola + WhatsApp */}
            <div className="md:col-span-7 flex flex-col justify-between space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  1. Copie o código Pix Copia e Cola
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Abra o aplicativo do seu banco, escolha <strong>Pix Copia e Cola</strong> e cole o
                  código abaixo com o valor exato já preenchido.
                </p>

                <div className="mt-3 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={createdOrder.pixPayload}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyPix(createdOrder.pixPayload)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    {copiedPix ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-400" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copiar Pix
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5">
                <p className="font-bold text-slate-900">Status de integração CJ Dropshipping:</p>
                <p>{createdOrder.cjSyncMessage}</p>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-base font-bold text-slate-950">
                  2. Envie o comprovante no WhatsApp
                </h2>
                <p className="text-xs text-slate-600">
                  Clique abaixo para enviar seu comprovante com todos os dados do pedido já
                  preenchidos e agilizar o envio internacional.
                </p>

                <a
                  href={criarLinkWhatsApp(msgComprovante)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <MessageCircle className="h-5 w-5" />
                  Enviar Comprovante no WhatsApp
                </a>

                <div className="grid gap-2 sm:grid-cols-2 pt-1">
                  <Link
                    href={`/rastreio?codigo=${encodeURIComponent(createdOrder.orderNumber)}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <PackageSearch className="h-4 w-4 text-emerald-600" />
                    Acompanhar Pedido
                  </Link>
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Voltar para a Loja
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // === CARRINHO VAZIO ===
  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-slate-200 bg-white p-10 shadow-xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-950">Seu carrinho está vazio</h1>
          <p className="mt-2 text-sm text-slate-600">
            Adicione pelo menos um produto na vitrine para calcular o frete e gerar o Pix.
          </p>
          <Link
            href="/#vitrine"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800"
          >
            Ir para a Vitrine
          </Link>
        </div>
      </main>
    );
  }

  const freteAtualBrl =
    selectedFreight?.valorBrl ?? (subtotalBrl >= freeShippingThresholdBrl ? 0 : 19.9);
  const descontoPixBrl =
    paymentMethod === "pix" && paymentOptions.pixDiscountPercent > 0
      ? Math.round(subtotalBrl * (paymentOptions.pixDiscountPercent / 100) * 100) / 100
      : 0;
  const totalEstimadoBrl = Math.max(
    0.01,
    Math.round((subtotalBrl - descontoPixBrl + freteAtualBrl) * 100) / 100
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" />
        Continuar comprando
      </Link>

      <div className="mt-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950">
          Finalizar Pedido
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Preencha seus dados de entrega e escolha pagar via Pix ou Cartão de Crédito (Mercado Pago).
        </p>
      </div>

      <form onSubmit={handleSubmitOrder} className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Formulário */}
        <div className="lg:col-span-7 space-y-6">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Dados pessoais */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-950">1. Dados do Destinatário</h2>
            <p className="mt-1 text-xs text-slate-500">
              O CPF é exigido pela Receita Federal e pelos Correios para liberar encomendas
              internacionais.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={customer.nomeCompleto}
                  onChange={(e) => updateField("nomeCompleto", e.target.value)}
                  placeholder="Ex.: Maria Clara Silva"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">CPF *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={customer.cpf}
                  onChange={(e) => updateField("cpf", formatarCPF(e.target.value))}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  WhatsApp com DDD *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={customer.whatsapp}
                  onChange={(e) => updateField("whatsapp", formatarTelefoneBR(e.target.value))}
                  placeholder="(81) 99999-9999"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  E-mail (para receber atualizações de rastreio) *
                </label>
                <input
                  type="email"
                  required
                  value={customer.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Endereço */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-950">2. Endereço de Entrega</h2>

            <div className="mt-5 grid gap-4 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">CEP *</label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={customer.cep}
                    onChange={(e) => updateField("cep", formatarCEP(e.target.value))}
                    placeholder="50010-000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  {cepLoading && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-600" />
                  )}
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Rua / Avenida *
                </label>
                <input
                  type="text"
                  required
                  value={customer.rua}
                  onChange={(e) => updateField("rua", e.target.value)}
                  placeholder="Nome da rua"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Número *</label>
                <input
                  type="text"
                  required
                  value={customer.numero}
                  onChange={(e) => updateField("numero", e.target.value)}
                  placeholder="123"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Complemento (opcional)
                </label>
                <input
                  type="text"
                  value={customer.complemento || ""}
                  onChange={(e) => updateField("complemento", e.target.value)}
                  placeholder="Apto, bloco, ponto de referência"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Bairro *</label>
                <input
                  type="text"
                  required
                  value={customer.bairro}
                  onChange={(e) => updateField("bairro", e.target.value)}
                  placeholder="Bairro"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Cidade *</label>
                <input
                  type="text"
                  required
                  value={customer.cidade}
                  onChange={(e) => updateField("cidade", e.target.value)}
                  placeholder="Cidade"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">UF *</label>
                <input
                  type="text"
                  required
                  maxLength={2}
                  value={customer.estado}
                  onChange={(e) => updateField("estado", e.target.value.toUpperCase())}
                  placeholder="PE"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm uppercase focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Modalidade de Frete CJ */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
                <Truck className="h-5 w-5 text-emerald-600" />
                3. Envio Internacional CJ Brasil
              </h2>
              {freightLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Cotando frete...
                </span>
              )}
            </div>

            {freightOptions.length === 0 ? (
              <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
                Digite seu CEP acima para cotar automaticamente as opções de entrega da CJ
                Dropshipping para sua região.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {freightOptions.map((opt) => {
                  const active = selectedFreight?.id === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-center justify-between rounded-2xl border p-4 transition ${
                        active
                          ? "border-emerald-600 bg-emerald-50/50"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="freight"
                          checked={active}
                          onChange={() => setSelectedFreight(opt)}
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <div>
                          <p className="text-sm font-bold text-slate-900">{opt.nome}</p>
                          <p className="text-xs text-slate-500">
                            Prazo estimado: {opt.prazoDias} • Rastreio completo
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-sm font-extrabold ${
                          opt.gratis ? "text-emerald-700" : "text-slate-900"
                        }`}
                      >
                        {opt.gratis ? "GRÁTIS" : formatarBRL(opt.valorBrl)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </section>

          {/* Forma de Pagamento */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <CreditCard className="h-5 w-5 text-emerald-600" />
              4. Forma de Pagamento
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  paymentMethod === "pix"
                    ? "border-emerald-600 bg-emerald-50/60"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "pix"}
                    onChange={() => setPaymentMethod("pix")}
                    className="mt-1 h-4 w-4 accent-emerald-600"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-emerald-700" />
                      <span className="text-sm font-bold text-slate-950">Pix Instantâneo</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      QR Code gerado na hora{paymentOptions.pixDiscountPercent > 0 ? ` com ${paymentOptions.pixDiscountPercent}% de desconto` : ""}. Confirmação rápida via WhatsApp.
                    </p>
                  </div>
                </div>
              </label>

              {paymentOptions.creditCardEnabled && (
                <label
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    paymentMethod === "credit_card"
                      ? "border-sky-600 bg-sky-50/60"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === "credit_card"}
                      onChange={() => setPaymentMethod("credit_card")}
                      className="mt-1 h-4 w-4 accent-sky-600"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-sky-700" />
                        <span className="text-sm font-bold text-slate-950">
                          Cartão de Crédito
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Em até <strong>{paymentOptions.maxInstallments}x</strong> com segurança pelo{" "}
                        <strong>Mercado Pago</strong>.
                      </p>
                    </div>
                  </div>
                </label>
              )}
            </div>

            {paymentMethod === "credit_card" && !paymentOptions.mercadoPagoConfigured && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                Aviso do gestor: cadastre <code className="font-mono font-bold">MERCADO_PAGO_ACCESS_TOKEN</code> na Vercel para ativar o redirecionamento ao Mercado Pago.
              </p>
            )}
          </section>
        </div>

        {/* Resumo do Pedido */}
        <aside className="lg:col-span-5">
          <div className="sticky top-28 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-950">Resumo do Pedido</h2>

            <ul className="mt-4 divide-y divide-slate-100">
              {items.map((item) => (
                <li key={item.vid} className="flex gap-3 py-3">
                  <img
                    src={item.imagem}
                    alt={item.titulo}
                    className="h-14 w-14 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="line-clamp-1 text-xs font-bold text-slate-900">{item.titulo}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.varianteNome} • Qtd: {item.quantidade}
                    </p>
                    <p className="mt-1 text-xs font-extrabold text-slate-900">
                      {formatarBRL(item.precoBrl * item.quantidade)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (impostos inclusos)</span>
                <span className="font-semibold text-slate-900">{formatarBRL(subtotalBrl)}</span>
              </div>
              {descontoPixBrl > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Desconto Pix ({paymentOptions.pixDiscountPercent}%)</span>
                  <span className="font-bold">- {formatarBRL(descontoPixBrl)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Frete estimado</span>
                <span
                  className={`font-semibold ${
                    freteAtualBrl === 0 ? "text-emerald-700" : "text-slate-900"
                  }`}
                >
                  {freteAtualBrl === 0 ? "GRÁTIS" : formatarBRL(freteAtualBrl)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-slate-950">
                <span>
                  {paymentMethod === "credit_card" ? "Total no Cartão" : "Total no Pix"}
                </span>
                <span className="text-xl text-emerald-700">{formatarBRL(totalEstimadoBrl)}</span>
              </div>
              {paymentMethod === "credit_card" && (
                <p className="text-right text-xs text-slate-500">
                  Parcelamento em até {paymentOptions.maxInstallments}x no Mercado Pago
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`mt-6 flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-sm transition disabled:opacity-60 cursor-pointer ${
                paymentMethod === "credit_card"
                  ? "bg-sky-600 hover:bg-sky-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {paymentMethod === "credit_card"
                    ? "Conectando ao Mercado Pago..."
                    : "Gerando Pix e Pedido..."}
                </>
              ) : paymentMethod === "credit_card" ? (
                <>
                  <CreditCard className="h-4 w-4" />
                  Pagar no Cartão (Mercado Pago)
                  <ExternalLink className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <QrCode className="h-4 w-4" />
                  Gerar QR Code Pix e Finalizar
                </>
              )}
            </button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {paymentMethod === "credit_card"
                ? "Ambiente criptografado do Mercado Pago • Parcelamento seguro"
                : "Pagamento direto na sua conta Pix • Sem taxas ocultas"}
            </p>
          </div>
        </aside>
      </form>
    </main>
  );
}
