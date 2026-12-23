"use client";

import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2, Truck, X, ArrowRight } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { PUBLIC_CONFIG } from "@/lib/config";
import { formatarBRL } from "@/lib/validators";

export function CartDrawer() {
  const { items, isOpen, subtotalBrl, closeCart, updateQuantity, removeItem } = useCart();

  if (!isOpen) return null;

  const threshold = PUBLIC_CONFIG.freeShippingThresholdBrl;
  const faltaFreteGratis = Math.max(0, threshold - subtotalBrl);
  const progresso = Math.min(100, (subtotalBrl / Math.max(1, threshold)) * 100);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#3b2117]/45 backdrop-blur-[2px]"
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-[#fdf8f5] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead6ca] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[#b57e48]" />
            <h2 className="font-serif-brand text-lg font-bold text-[#3b2117]">Sua Sacola</h2>
            <span className="rounded-full bg-[#f6e4da] px-2 py-0.5 text-xs font-bold text-[#3b2117]">
              {items.reduce((acc, i) => acc + i.quantidade, 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={closeCart}
            className="rounded-lg p-1.5 text-[#7d5847] hover:bg-[#faf0ea] hover:text-[#3b2117] cursor-pointer"
            aria-label="Fechar sacola"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de frete grátis */}
        <div className="border-b border-[#ead6ca] bg-[#faf0ea] px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#6e4b3c]">
            <Truck className="h-4 w-4 text-[#b57e48] shrink-0" />
            {faltaFreteGratis === 0 ? (
              <span className="font-semibold text-[#8c5a2b]">
                Parabéns! Você desbloqueou Frete Grátis Standard!
              </span>
            ) : (
              <span>
                Faltam <strong className="text-[#3b2117]">{formatarBRL(faltaFreteGratis)}</strong>{" "}
                para ganhar <strong className="text-[#986432]">Frete Grátis</strong>
              </span>
            )}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ead6ca]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#c48d53] to-[#986432] transition-all duration-300"
              style={{ width: `${progresso}%` }}
            />
          </div>
        </div>

        {/* Itens */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f6e4da] text-[#b57e48]">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <p className="font-serif-brand text-base font-bold text-[#3b2117]">
                Sua sacola está vazia
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#6e4b3c]">
                Explore os produtos selecionados na vitrine com curadoria do Studio Laura
                Nascimento.
              </p>
              <button
                type="button"
                onClick={closeCart}
                className="mt-5 rounded-xl bg-[#3b2117] px-5 py-2.5 text-sm font-semibold text-[#fdf8f5] hover:bg-[#543022] cursor-pointer"
              >
                Explorar Vitrine
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.vid}
                  className="flex gap-3.5 rounded-xl border border-[#ead6ca] bg-white p-3"
                >
                  <img
                    src={item.imagem}
                    alt={item.titulo}
                    className="h-20 w-20 rounded-lg border border-[#f2e2d8] bg-white p-1 object-contain shrink-0"
                  />
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/produto/${encodeURIComponent(item.productId)}`}
                          onClick={closeCart}
                          className="line-clamp-2 text-sm font-semibold text-[#3b2117] hover:text-[#a6723e]"
                        >
                          {item.titulo}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.vid)}
                          className="text-[#9c7866] hover:text-rose-600 cursor-pointer"
                          aria-label="Remover item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-[#7d5847]">{item.varianteNome}</p>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-[#ead6ca] bg-[#fdf8f5]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.vid, item.quantidade - 1)}
                          className="p-1.5 text-[#6e4b3c] hover:text-[#3b2117] cursor-pointer"
                          aria-label="Diminuir quantidade"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-7 text-center text-xs font-bold text-[#3b2117]">
                          {item.quantidade}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.vid, item.quantidade + 1)}
                          className="p-1.5 text-[#6e4b3c] hover:text-[#3b2117] cursor-pointer"
                          aria-label="Aumentar quantidade"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="text-sm font-extrabold text-[#3b2117]">
                        {formatarBRL(item.precoBrl * item.quantidade)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Rodapé da sacola */}
        {items.length > 0 && (
          <div className="border-t border-[#ead6ca] bg-white px-5 py-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#6e4b3c]">Subtotal (impostos inclusos)</span>
              <span className="text-lg font-extrabold text-[#3b2117]">
                {formatarBRL(subtotalBrl)}
              </span>
            </div>
            <p className="text-xs text-[#7d5847]">
              Frete e pagamento via Pix ou Cartão (Mercado Pago) na próxima etapa.
            </p>
            <Link
              href="/checkout"
              onClick={closeCart}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105"
            >
              Finalizar Pedido (Pix ou Cartão)
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
}
