import { promises as fs } from "fs";
import path from "path";
import type { OrderRecord, TrackingResult } from "./types";

const globalOrders = globalThis as unknown as {
  __lnstoreOrders?: Map<string, OrderRecord>;
};

if (!globalOrders.__lnstoreOrders) {
  globalOrders.__lnstoreOrders = new Map<string, OrderRecord>();
}

const DATA_FILE = path.join(process.cwd(), ".data", "orders.json");

async function readDiskOrders(): Promise<Record<string, OrderRecord>> {
  try {
    const content = await fs.readFile(DATA_FILE, "utf-8");
    return JSON.parse(content) as Record<string, OrderRecord>;
  } catch {
    return {};
  }
}

async function writeDiskOrders(orders: Record<string, OrderRecord>): Promise<void> {
  try {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(orders, null, 2), "utf-8");
  } catch {
    // Em ambientes serverless read-only (ex.: Vercel), mantém apenas em memória.
  }
}

export async function saveOrderRecord(order: OrderRecord): Promise<void> {
  globalOrders.__lnstoreOrders!.set(order.orderNumber.toUpperCase(), order);
  const disk = await readDiskOrders();
  disk[order.orderNumber.toUpperCase()] = order;
  await writeDiskOrders(disk);
}

export async function findOrderRecord(code: string): Promise<OrderRecord | null> {
  const normalized = code.trim().toUpperCase();
  const inMemory = globalOrders.__lnstoreOrders!.get(normalized);
  if (inMemory) return inMemory;

  const disk = await readDiskOrders();
  if (disk[normalized]) {
    globalOrders.__lnstoreOrders!.set(normalized, disk[normalized]);
    return disk[normalized];
  }

  for (const order of Object.values(disk)) {
    if (order.cjTrackingNumber?.toUpperCase() === normalized) {
      return order;
    }
  }

  return null;
}

export function buildDemoTracking(code: string, order?: OrderRecord | null): TrackingResult {
  const normalized = code.trim().toUpperCase();

  if (order) {
    const createdDate = new Date(order.createdAt).toLocaleString("pt-BR");
    return {
      codigo: order.cjTrackingNumber || order.orderNumber,
      orderNumber: order.orderNumber,
      transportadora: order.freteSelecionado.transportadoraCJ || "CJPacket Brasil",
      statusAtual:
        order.cjOrderId
          ? "Pedido sincronizado na CJ Dropshipping • Aguardando confirmação Pix"
          : "Pedido registrado • Aguardando confirmação do pagamento Pix",
      previsaoEntrega: order.freteSelecionado.prazoDias,
      origem: "Shenzhen / Yiwu — China (CJ Warehouse)",
      destino: `${order.cliente.cidade} - ${order.cliente.estado}, Brasil`,
      fonte: order.fonte,
      eventos: [
        {
          data: createdDate,
          local: "LNStore • Brasil",
          descricao: `Pedido ${order.orderNumber} criado com ${order.itens.length} item(ns). Aguardando comprovante Pix para liberação do envio.`,
          concluido: true,
        },
        ...(order.cjOrderId
          ? [
              {
                data: createdDate,
                local: "CJ Dropshipping API",
                descricao: `Pré-pedido ${order.cjOrderId} registrado na CJ (${order.cjOrderStatus || "CREATED"}).`,
                concluido: true,
              },
            ]
          : []),
      ],
    };
  }

  // Código de demonstração fixo para o usuário testar a experiência completa de rastreio
  return {
    codigo: normalized,
    orderNumber: normalized.startsWith("LN-") ? normalized : "LN-20261221-DEMO",
    transportadora: "CJPacket Brasil / Correios",
    statusAtual: "Objeto liberado na alfândega (Curitiba/PR) • Em trânsito para sua cidade",
    previsaoEntrega: "Entrega estimada em 4 a 6 dias úteis",
    origem: "Yiwu — China (CJ Warehouse)",
    destino: "Recife - PE, Brasil",
    fonte: "demo",
    eventos: [
      {
        data: "20/12/2026 14:22",
        local: "Curitiba / PR — Unidade de Logística Integrada",
        descricao: "Fiscalização aduaneira concluída (Remessa Conforme — impostos quitados). Encaminhado para centro de distribuição.",
        concluido: true,
      },
      {
        data: "17/12/2026 08:45",
        local: "São Paulo / SP — Aeroporto de Guarulhos",
        descricao: "Objeto recebido no Brasil e encaminhado para conferência alfandegária.",
        concluido: true,
      },
      {
        data: "13/12/2026 21:10",
        local: "Hong Kong — Hub Internacional",
        descricao: "Voo internacional partido com destino ao Brasil.",
        concluido: true,
      },
      {
        data: "11/12/2026 11:05",
        local: "Yiwu — CJ Dropshipping Warehouse",
        descricao: "Pedido separado, conferido e embalado com etiqueta internacional.",
        concluido: true,
      },
    ],
  };
}
