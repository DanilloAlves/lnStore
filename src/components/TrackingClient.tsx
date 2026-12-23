"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  PackageSearch,
  Search,
  Truck,
} from "lucide-react";
import type { TrackingResult } from "@/lib/types";

interface TrackingClientProps {
  initialCode?: string;
}

export function TrackingClient({ initialCode = "" }: TrackingClientProps) {
  const [codigo, setCodigo] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TrackingResult | null>(null);

  const consultar = async (codeToSearch: string) => {
    const trimmed = codeToSearch.trim();
    if (!trimmed) {
      setError("Digite um código de rastreio ou número do pedido.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const resp = await fetch(`/api/rastreio?codigo=${encodeURIComponent(trimmed)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setResult(null);
        setError(data.error || "Código não encontrado.");
        return;
      }
      setResult(data.rastreio);
    } catch {
      setError("Não foi possível consultar o rastreio agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) {
      consultar(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    consultar(codigo);
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <div className="rounded-3xl border border-[#ead6ca] bg-white p-6 sm:p-10 shadow-2xs">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#3b2117] text-[#e7be8a] shadow-xs">
            <PackageSearch className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-serif-brand text-2xl sm:text-3xl font-bold text-[#3b2117]">
              Rastrear Pedido
            </h1>
            <p className="text-sm text-[#6e4b3c]">
              Acompanhe o andamento da sua entrega em tempo real com a LNStore.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9c7866]" />
            <input
              type="text"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ex.: LN-DEMO-2026 ou código de rastreio..."
              className="w-full rounded-xl border border-[#ead6ca] bg-[#fdf8f5] py-3 pl-10 pr-4 text-sm font-medium text-[#3b2117] placeholder:text-[#a58677] focus:border-[#b57e48] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3b2117] px-6 py-3 text-sm font-bold text-[#fdf8f5] transition hover:bg-[#543022] disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Rastrear"}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#7d5847]">
          <span>Quer ver como funciona?</span>
          <button
            type="button"
            onClick={() => {
              setCodigo("LN-DEMO-2026");
              consultar("LN-DEMO-2026");
            }}
            className="font-bold text-[#986432] underline decoration-[#d4a36e] underline-offset-2 hover:text-[#3b2117] cursor-pointer"
          >
            Testar código de demonstração (LN-DEMO-2026)
          </button>
        </div>

        {error && (
          <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="mt-8 space-y-6">
            {/* Cabeçalho do status */}
            <div className="rounded-2xl border border-[#dfbfb0] bg-[#faf0ea] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#986432]">
                    {result.transportadora} •{" "}
                    {result.fonte === "cj" ? "Dados ao vivo" : "Consulta Local"}
                  </span>
                  <h2 className="font-serif-brand mt-1 text-lg font-bold text-[#3b2117]">
                    {result.statusAtual}
                  </h2>
                </div>
                <span className="rounded-xl border border-[#dfbfb0] bg-white px-3.5 py-1.5 font-mono text-xs font-bold text-[#3b2117]">
                  {result.codigo}
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs text-[#6e4b3c]">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#b57e48] shrink-0" />
                  <span>
                    <strong className="text-[#3b2117]">Origem:</strong> {result.origem}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-[#b57e48] shrink-0" />
                  <span>
                    <strong className="text-[#3b2117]">Destino:</strong> {result.destino}
                  </span>
                </div>
                {result.previsaoEntrega && (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#b57e48] shrink-0" />
                    <span>
                      <strong className="text-[#3b2117]">Previsão:</strong>{" "}
                      {result.previsaoEntrega}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Linha do tempo */}
            <div>
              <h3 className="text-sm font-bold text-[#3b2117] mb-4">Histórico de movimentação</h3>
              <ol className="relative ml-3 border-l-2 border-[#ead6ca] space-y-6">
                {result.eventos.map((ev, idx) => (
                  <li key={idx} className="ml-6">
                    <span
                      className={`absolute -left-[9px] flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${
                        idx === 0 ? "bg-[#b57e48]" : "bg-[#dfbfb0]"
                      }`}
                    />
                    <p className="text-xs font-bold text-[#8c634f]">
                      {ev.data} • {ev.local}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#3b2117]">{ev.descricao}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
