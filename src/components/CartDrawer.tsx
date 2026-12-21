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
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-slate-900" />
            <h2 className="text-base font-bold text-slate-900">Seu Carrinho</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {items.reduce((acc, i) => acc + i.quantidade, 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={closeCart}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Fechar carrinho"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de frete grátis */}
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Truck className="h-4 w-4 text-emerald-600 shrink-0" />
            {faltaFreteGratis === 0 ? (
              <span className="text-emerald-700 font-semibold">
                Parabéns! Você desbloqueou Frete Grátis Standard!
              </span>
            ) : (
              <span>
                Faltam <strong>{formatarBRL(faltaFreteGratis)}</strong> para ganhar{" "}
                <strong className="text-emerald-700">Frete Grátis</strong>
              </span>
            )}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progresso}%` }}
            />
          </div>
        </div>

        {/* Itens */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <p className="text-sm font-semibold text-slate-900">Seu carrinho está vazio</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Explore os produtos selecionados na vitrine com entrega rastreada e impostos inclusos.
              </p>
              <button
                type="button"
                onClick={closeCart}
                className="mt-5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Explorar Vitrine
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.vid}
                  className="flex gap-3.5 rounded-xl border border-slate-200/80 bg-white p-3"
                >
                  <img
                    src={item.imagem}
                    alt={item.titulo}
                    className="h-20 w-20 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/produto/${encodeURIComponent(item.productId)}`}
                          onClick={closeCart}
                          className="line-clamp-2 text-sm font-semibold text-slate-900 hover:text-emerald-700"
                        >
                          {item.titulo}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.vid)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Remover item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{item.varianteNome}</p>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.vid, item.quantidade - 1)}
                          className="p-1.5 text-slate-600 hover:text-slate-950 cursor-pointer"
                          aria-label="Diminuir quantidade"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-7 text-center text-xs font-bold text-slate-900">
                          {item.quantidade}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.vid, item.quantidade + 1)}
                          className="p-1.5 text-slate-600 hover:text-slate-950 cursor-pointer"
                          aria-label="Aumentar quantidade"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="text-sm font-extrabold text-slate-900">
                        {formatarBRL(item.precoBrl * item.quantidade)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Rodapé do carrinho */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-5 py-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Subtotal (impostos inclusos)</span>
              <span className="text-lg font-extrabold text-slate-950">
                {formatarBRL(subtotalBrl)}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Frete internacional e pagamento via Pix ou Cartão (Mercado Pago) na próxima etapa.
            </p>
            <Link
              href="/checkout"
              onClick={closeCart}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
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
