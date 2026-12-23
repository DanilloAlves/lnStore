import Link from "next/link";
import { ShieldCheck, Sparkles, MessageCircle, Heart, CalendarHeart } from "lucide-react";
import { PUBLIC_CONFIG } from "@/lib/config";
import { criarLinkWhatsApp, criarLinkWhatsAppStudio } from "@/lib/validators";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-[#ead6ca] bg-[#fffdfb]">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-[#d4a373]/70 bg-[#f6e4da]">
                <img
                  src="/images/brand/logo-ln.jpg"
                  alt="Logo Laura Nascimento"
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <span className="font-serif-brand block text-lg font-bold text-[#3b2117]">
                  {PUBLIC_CONFIG.storeName}
                </span>
                <span className="block text-xs font-medium text-[#8c634f]">
                  Studio Laura Nascimento • Seu cuidado em boas mãos
                </span>
              </div>
            </div>
            <p className="mt-4 max-w-md text-sm text-[#6e4b3c] leading-relaxed">
              Curadoria pessoal de beleza, autocuidado, casa e achados selecionados com carinho e
              critério — reunindo ofertas verificadas com atendimento acolhedor pelo WhatsApp.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5 text-xs font-medium text-[#5c392a]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#faf0ea] border border-[#ead6ca] px-3 py-1">
                <Sparkles className="h-3.5 w-3.5 text-[#b57e48]" />
                Curadoria Laura Nascimento
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#faf0ea] border border-[#ead6ca] px-3 py-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#b57e48]" />
                Ofertas Verificadas
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#faf0ea] border border-[#ead6ca] px-3 py-1">
                <Heart className="h-3.5 w-3.5 text-[#b57e48]" />
                Beleza &amp; Bem-Estar
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#3b2117]">Navegação</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#6e4b3c]">
              <li>
                <Link href="/#vitrine" className="hover:text-[#3b2117]">
                  Vitrine de Ofertas
                </Link>
              </li>
              <li>
                <Link href="/#sobre-laura" className="hover:text-[#3b2117]">
                  Studio Laura Nascimento
                </Link>
              </li>
              <li>
                <Link href="/rastreio" className="hover:text-[#3b2117]">
                  Rastrear Meu Pedido
                </Link>
              </li>
              <li>
                <Link href="/checkout" className="hover:text-[#3b2117]">
                  Finalizar Compra
                </Link>
              </li>
              <li>
                <Link href="/admin" className="text-[#a78574] hover:text-[#6e4b3c]">
                  Painel do Gestor
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#3b2117]">
              Atendimento &amp; Redes
            </h3>
            <p className="mt-3 text-sm text-[#6e4b3c]">
              Quer indicação de produto ou agendar um cuidado no Studio? Fale com a gente:
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <a
                href={criarLinkWhatsAppStudio(
                  "Olá Laura! Vim pelo site da LNStore e gostaria de agendar um procedimento no Studio Laura Nascimento."
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#b8824b] to-[#986432] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:brightness-105"
              >
                <CalendarHeart className="h-4 w-4" />
                Agendar Procedimento (Studio)
              </a>
              <a
                href={criarLinkWhatsApp("Olá! Vim pela LNStore e preciso de atendimento sobre compras e pedidos.")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3b2117] px-4 py-2.5 text-xs font-bold text-[#fdf8f5] shadow-xs transition hover:bg-[#543022]"
              >
                <MessageCircle className="h-4 w-4 text-[#e7be8a]" />
                Atendimento de Compras (Loja)
              </a>
              <a
                href="https://instagram.com/lauranascimento58"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#ead6ca] bg-[#faf0ea] px-4 py-2 text-xs font-semibold text-[#5b3423] transition hover:bg-[#f4dfd3]"
              >
                Instagram @lauranascimento58
              </a>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-[#f0e0d6] pt-6 text-xs text-[#8c634f] sm:flex-row">
          <p>
            © {new Date().getFullYear()} {PUBLIC_CONFIG.storeName} • Studio Laura Nascimento. Todos
            os direitos reservados.
          </p>
          <p className="font-serif-brand italic text-[#7c5643]">
            Beleza, autoestima e bem-estar em um só lugar.
          </p>
        </div>
      </div>
    </footer>
  );
}
