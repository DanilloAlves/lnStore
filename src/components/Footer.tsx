import Link from "next/link";
import { ShieldCheck, Truck, MessageCircle, Globe } from "lucide-react";
import { PUBLIC_CONFIG } from "@/lib/config";
import { criarLinkWhatsApp } from "@/lib/validators";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-xs font-extrabold text-white">
                LN
              </span>
              <span className="text-lg font-extrabold text-slate-900">
                {PUBLIC_CONFIG.storeName}
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm text-slate-600 leading-relaxed">
              Curadoria de produtos úteis direto dos centros de distribuição internacionais com
              integração à CJ Dropshipping, preços transparentes em Reais, impostos inclusos e
              acompanhamento humanizado pelo WhatsApp.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Impostos Inclusos
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1">
                <Truck className="h-3.5 w-3.5 text-emerald-600" />
                Rastreio Completo
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1">
                <Globe className="h-3.5 w-3.5 text-emerald-600" />
                Logística CJ Dropshipping
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">Navegação</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/#vitrine" className="hover:text-slate-950">
                  Vitrine de Produtos
                </Link>
              </li>
              <li>
                <Link href="/rastreio" className="hover:text-slate-950">
                  Rastrear Meu Pedido
                </Link>
              </li>
              <li>
                <Link href="/checkout" className="hover:text-slate-950">
                  Checkout Pix
                </Link>
              </li>
              <li>
                <Link href="/admin" className="text-slate-400 hover:text-slate-700">
                  Painel do Gestor
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">Atendimento</h3>
            <p className="mt-3 text-sm text-slate-600">
              Dúvidas sobre prazos, variantes ou pedidos? Fale direto com nossa equipe:
            </p>
            <a
              href={criarLinkWhatsApp("Olá! Preciso de atendimento na LNStore.")}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Atendimento no WhatsApp
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} {PUBLIC_CONFIG.storeName} • Todos os direitos reservados.</p>
          <p>Prazo médio de entrega internacional: 12 a 25 dias corridos com código de rastreio.</p>
        </div>
      </div>
    </footer>
  );
}
