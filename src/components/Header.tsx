"use client";

import Link from "next/link";
import { PackageSearch, ShoppingBag, MessageCircle, ShieldCheck } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { PUBLIC_CONFIG } from "@/lib/config";
import { criarLinkWhatsApp } from "@/lib/validators";

export function Header() {
  const { totalItems, openCart } = useCart();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      {/* Faixa superior de confiança */}
      <div className="bg-slate-950 text-slate-200 text-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-1.5">
          <p className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Impostos inclusos • Sem taxas surpresa nos Correios</span>
          </p>
          <p className="hidden sm:block text-slate-300">
            Frete Grátis em pedidos acima de{" "}
            <strong className="text-emerald-400">
              R$ {PUBLIC_CONFIG.freeShippingThresholdBrl.toFixed(2).replace(".", ",")}
            </strong>
          </p>
        </div>
      </div>

      {/* Navegação principal */}
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
        <Link href="/" className="flex items-center gap-3 group">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-extrabold tracking-tight text-white shadow-sm transition group-hover:bg-emerald-600">
            LN
          </span>
          <div>
            <span className="block text-base font-extrabold leading-tight tracking-tight text-slate-900">
              {PUBLIC_CONFIG.storeName}
            </span>
            <span className="block text-[11px] font-medium text-slate-500">
              Importados selecionados • Rastreio completo
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
          <Link href="/#vitrine" className="transition hover:text-slate-950">
            Vitrine
          </Link>
          <Link href="/#como-funciona" className="transition hover:text-slate-950">
            Como Funciona
          </Link>
          <Link
            href="/rastreio"
            className="inline-flex items-center gap-1.5 transition hover:text-slate-950"
          >
            <PackageSearch className="h-4 w-4 text-emerald-600" />
            Rastrear Pedido
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/rastreio"
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Rastrear Pedido"
          >
            <PackageSearch className="h-5 w-5" />
          </Link>

          <a
            href={criarLinkWhatsApp("Olá! Vim pela LNStore e gostaria de tirar uma dúvida.")}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </a>

          <button
            type="button"
            onClick={openCart}
            className="relative inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 cursor-pointer"
            aria-label="Abrir carrinho"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Carrinho</span>
            {totalItems > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-slate-950">
                {totalItems}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
