"use client";

import Link from "next/link";
import { PackageSearch, ShoppingBag, MessageCircle, Sparkles } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { PUBLIC_CONFIG } from "@/lib/config";
import { criarLinkWhatsApp } from "@/lib/validators";

export function Header() {
  const { totalItems, openCart } = useCart();

  return (
    <header className="sticky top-0 z-40 border-b border-[#ead6ca] bg-[#fffdfb]/95 backdrop-blur">
      {/* Faixa superior elegante em Marrom Espresso + Dourado */}
      <div className="bg-[#3b2117] text-[#f7e5d9] text-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-1.5">
          <p className="flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5 text-[#e7be8a]" />
            <span>Studio Laura Nascimento • Beleza, autoestima e achados selecionados</span>
          </p>
          <p className="hidden sm:block text-[#e7ccb9]">
            Curadoria com o <strong className="text-[#f0cc9c]">melhor preço verificado</strong>
          </p>
        </div>
      </div>

      {/* Navegação principal */}
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative h-12 w-12 overflow-hidden rounded-full border-2 border-[#d4a373]/70 bg-[#f6e4da] shadow-sm transition group-hover:scale-105 group-hover:border-[#b57e48]">
            <img
              src="/images/brand/logo-ln.jpg"
              alt="Logo LNStore Laura Nascimento"
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <span className="font-serif-brand block text-lg font-bold leading-tight tracking-tight text-[#3b2117]">
              {PUBLIC_CONFIG.storeName}
            </span>
            <span className="block text-[11px] font-medium tracking-wide text-[#8c634f]">
              by Laura Nascimento
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-[#6e4b3c]">
          <Link href="/#vitrine" className="transition hover:text-[#3b2117]">
            Vitrine
          </Link>
          <Link href="/#sobre-laura" className="transition hover:text-[#3b2117]">
            Sobre a Marca
          </Link>
          <Link href="/#como-funciona" className="transition hover:text-[#3b2117]">
            Como Funciona
          </Link>
          <Link
            href="/rastreio"
            className="inline-flex items-center gap-1.5 transition hover:text-[#3b2117]"
          >
            <PackageSearch className="h-4 w-4 text-[#b57e48]" />
            Rastrear Pedido
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/rastreio"
            className="inline-flex md:hidden items-center justify-center rounded-xl border border-[#ead6ca] bg-[#fdf8f5] p-2 text-[#5c392a] hover:bg-[#f6e4da]"
            aria-label="Rastrear Pedido"
          >
            <PackageSearch className="h-5 w-5" />
          </Link>

          <a
            href={criarLinkWhatsApp(
              "Olá Laura! Vim pela LNStore e gostaria de tirar uma dúvida."
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#dfbfb0] bg-[#fbf0ea] px-3.5 py-2 text-xs font-semibold text-[#5b3423] transition hover:bg-[#f5dfd3]"
          >
            <MessageCircle className="h-4 w-4 text-[#b57e48]" />
            WhatsApp
          </a>

          <button
            type="button"
            onClick={openCart}
            className="relative inline-flex items-center gap-2 rounded-xl bg-[#3b2117] px-3.5 py-2.5 text-sm font-semibold text-[#fdf8f5] shadow-sm transition hover:bg-[#543022] cursor-pointer"
            aria-label="Abrir carrinho"
          >
            <ShoppingBag className="h-4 w-4 text-[#e7be8a]" />
            <span className="hidden sm:inline">Sacola</span>
            {totalItems > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d4a068] px-1.5 text-[11px] font-bold text-[#2c160e]">
                {totalItems}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
