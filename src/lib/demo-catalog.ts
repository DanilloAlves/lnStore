import { getPresetById } from "./content-filter";
import { calcularPrecoBrasil } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { FreightOption, Product } from "./types";

interface DemoProductSeed {
  id: string;
  pid: string;
  sku: string;
  titulo: string;
  categoria: string;
  descricaoCurta: string;
  descricaoCompleta: string;
  especificacoes: string[];
  imagemPrincipal: string;
  precoUsd: number;
  freteEstimadoUsd?: number;
  prazoEntrega: string;
  avaliacao: number;
  totalAvaliacoes: number;
  destaque?: boolean;
  badge?: string;
  variantes: Array<{
    id: string;
    vid: string;
    sku: string;
    nome: string;
    precoUsd: number;
    estoque: number;
  }>;
}

const DEMO_SEEDS: DemoProductSeed[] = [
  {
    id: "sup-vacuo-360",
    pid: "DEMO-PID-SUP-VACUO-360",
    sku: "SUP-VACUO-360",
    titulo: "Suporte Magnético Veicular a Vácuo (Liga de Zinco)",
    categoria: "Automotivo",
    descricaoCurta:
      "Trava mecânica a vácuo com rotação 360°. Fixa firme no painel ou vidro sem cola permanente.",
    descricaoCompleta:
      "Projetado em liga de zinco usinada com ventosa de sucção mecânica a vácuo de alta pressão. Compatível com celulares MagSafe e acompanha anel magnético ultrafino para qualquer smartphone Android ou iPhone. Rotação livre em 360° e braço articulado dobrável para ajuste perfeito no painel, vidro ou até espelhos.",
    especificacoes: [
      "Material: Liga de zinco anodizada + silicone antiderrapante",
      "Fixação: Ventosa a vácuo mecânico (não usa cola, não deixa resíduo)",
      "Ímãs: 20 ímãs N52 de neodímio compatíveis com MagSafe",
      "Acompanha: 1x Suporte a vácuo, 2x Anéis magnéticos universais, 1x Chave de ajuste",
    ],
    imagemPrincipal: "/images/products/suporte-magnetico.jpg",
    precoUsd: 3.9,
    freteEstimadoUsd: 2.8,
    prazoEntrega: "12 a 20 dias corridos",
    avaliacao: 4.9,
    totalAvaliacoes: 184,
    destaque: true,
    badge: "Mais Vendido",
    variantes: [
      {
        id: "sup-vacuo-preto",
        vid: "DEMO-VID-SUP-PRETO",
        sku: "SUP-VACUO-360-BLK",
        nome: "Preto Fosco",
        precoUsd: 3.9,
        estoque: 64,
      },
      {
        id: "sup-vacuo-prata",
        vid: "DEMO-VID-SUP-PRATA",
        sku: "SUP-VACUO-360-SLV",
        nome: "Titânio Prata",
        precoUsd: 4.3,
        estoque: 39,
      },
    ],
  },
  {
    id: "lav-port-bat",
    pid: "DEMO-PID-LAV-PORT-BAT",
    sku: "LAV-PORT-BAT",
    titulo: "Pistola Lavadora de Alta Pressão Portátil a Bateria",
    categoria: "Ferramentas & Garagem",
    descricaoCurta:
      "Puxa água direto de um balde ou garrafa PET. Ideal para lavar carro, moto ou ar-condicionado sem tomada.",
    descricaoCompleta:
      "Liberdade total para higienizar veículos, quintais, varandas e condensadoras de ar-condicionado sem depender de torneira ou tomada elétrica. Possui sistema autoescorvante com filtro de impurezas na mangueira de 5 metros, bicos intercambiáveis (0°, 40° e canhão de espuma) e maleta rígida para transporte.",
    especificacoes: [
      "Pressão nominal: até 35 Bar / 500 PSI com motor de cobre",
      "Bateria: Lítio recarregável 48VF (autonomia de 30 a 45 min)",
      "Mangueira: 5 metros com cesto filtro anti-detritos",
      "Incluso: Maleta rígida, 2 bicos, reservatório de espuma (snow foam), carregador bivolt",
    ],
    imagemPrincipal: "/images/products/lavadora-portatil.jpg",
    precoUsd: 16.5,
    freteEstimadoUsd: 6.5,
    prazoEntrega: "14 a 25 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 127,
    destaque: true,
    badge: "Frete Grátis",
    variantes: [
      {
        id: "lav-1bat",
        vid: "DEMO-VID-LAV-1BAT",
        sku: "LAV-PORT-BAT-1B",
        nome: "Kit Completo + 1 Bateria 48VF",
        precoUsd: 16.5,
        estoque: 28,
      },
      {
        id: "lav-2bat",
        vid: "DEMO-VID-LAV-2BAT",
        sku: "LAV-PORT-BAT-2B",
        nome: "Kit Turbo + 2 Baterias 48VF",
        precoUsd: 21.8,
        estoque: 19,
      },
    ],
  },
  {
    id: "org-gir-kit2",
    pid: "DEMO-PID-ORG-GIR-KIT2",
    sku: "ORG-GIR-KIT2",
    titulo: "Kit 2 Organizadores Giratórios 360° Transparentes",
    categoria: "Casa & Organização",
    descricaoCurta:
      "Acesso rápido para temperos, potes e garrafas em geladeiras e armários sem bagunça.",
    descricaoCompleta:
      "Transforme a organização da geladeira, despensa ou banheiro com bandejas giratórias 360° em acrílico PET cristalino livre de BPA. O rolamento suave com esferas de aço inoxidável permite alcançar itens no fundo do armário com um único toque, mantendo tudo visível e estável graças às bordas elevadas.",
    especificacoes: [
      "Conteúdo: Kit com 2 bandejas giratórias (diâmetro 23 cm cada)",
      "Material: Acrílico PET espesso transparente, livre de BPA",
      "Base: Rolamento 360° em aço inox + pés antiderrapantes",
      "Uso: Geladeiras, armários de cozinha, despensa e cosméticos",
    ],
    imagemPrincipal: "/images/products/organizador-giratorio.jpg",
    precoUsd: 4.9,
    freteEstimadoUsd: 3.2,
    prazoEntrega: "12 a 22 dias corridos",
    avaliacao: 4.9,
    totalAvaliacoes: 93,
    destaque: true,
    badge: "Kit Econômico",
    variantes: [
      {
        id: "org-kit2-23",
        vid: "DEMO-VID-ORG-KIT2-23",
        sku: "ORG-GIR-KIT2-23",
        nome: "Kit 2 Unidades (23cm)",
        precoUsd: 4.9,
        estoque: 52,
      },
      {
        id: "org-kit2-28",
        vid: "DEMO-VID-ORG-KIT2-28",
        sku: "ORG-GIR-KIT2-28",
        nome: "Kit 2 Unidades Grande (28cm)",
        precoUsd: 6.8,
        estoque: 31,
      },
    ],
  },
  {
    id: "mini-asp-3em1",
    pid: "DEMO-PID-MINI-ASP-3EM1",
    sku: "MINI-ASP-3EM1",
    titulo: "Mini Aspirador Portátil 3 em 1 Sem Fio USB-C",
    categoria: "Automotivo",
    descricaoCurta:
      "Aspira, sopra e infla com alta sucção. Cabe no porta-luvas e limpa cantos do carro, teclados e sofás.",
    descricaoCompleta:
      "Compacto, leve e surpreendentemente potente. Equipado com motor brushless de alta rotação e filtro HEPA lavável, remove migalhas, poeira de saídas de ar e pelos de pets em segundos. Carrega em qualquer porta USB-C e acompanha ponteiras de sucção, escova e bico soprador.",
    especificacoes: [
      "Sucção: 12.000 Pa com motor sem escovas (baixo ruído)",
      "Funções: Aspirador, soprador de poeira e bomba a vácuo",
      "Filtro: HEPA reutilizável e lavável em água corrente",
      "Recarga: Cabo USB-C incluso (bateria de 4000mAh)",
    ],
    imagemPrincipal: "/images/products/mini-aspirador.jpg",
    precoUsd: 7.6,
    freteEstimadoUsd: 3.9,
    prazoEntrega: "12 a 22 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 112,
    destaque: true,
    badge: "Novo",
    variantes: [
      {
        id: "asp-grafite",
        vid: "DEMO-VID-ASP-GRF",
        sku: "MINI-ASP-3EM1-GRF",
        nome: "Grafite Metálico (12.000 Pa)",
        precoUsd: 7.6,
        estoque: 41,
      },
      {
        id: "asp-pro",
        vid: "DEMO-VID-ASP-PRO",
        sku: "MINI-ASP-3EM1-PRO",
        nome: "Versão Pro + 2 Filtros Extras",
        precoUsd: 9.4,
        estoque: 24,
      },
    ],
  },
  {
    id: "lum-led-sensor",
    pid: "DEMO-PID-LUM-LED-SENSOR",
    sku: "LUM-LED-SENSOR",
    titulo: "Barra Luminária LED Magnética com Sensor de Movimento",
    categoria: "Casa & Organização",
    descricaoCurta:
      "Acende automaticamente ao detectar presença. Instalação magnética sem fios para armários, closets e escadas.",
    descricaoCompleta:
      "Iluminação arquitetônica instantânea sem furos ou eletricista. O corpo ultrafino em alumínio anodizado fixa-se via placas magnéticas inclusas para facilitar a retirada na hora de recarregar via USB-C. Possui 3 temperaturas de cor (quente, neutra e fria) e modo sensor inteligente noturno.",
    especificacoes: [
      "Corpo: Alumínio anodizado ultrafino (9 mm de espessura)",
      "Sensor: Infravermelho com alcance de 3 metros e ângulo de 120°",
      "Modos: Sempre ligado, Sensor Noturno e Sensor Contínuo",
      "Recarga: USB-C com autonomia de até 45 dias em modo sensor",
    ],
    imagemPrincipal: "/images/products/luminaria-sensor.jpg",
    precoUsd: 4.4,
    freteEstimadoUsd: 2.9,
    prazoEntrega: "12 a 21 dias corridos",
    avaliacao: 4.9,
    totalAvaliacoes: 78,
    destaque: false,
    variantes: [
      {
        id: "lum-40cm",
        vid: "DEMO-VID-LUM-40",
        sku: "LUM-LED-SENSOR-40",
        nome: "Barra 40cm (Luz 3 Cores)",
        precoUsd: 4.4,
        estoque: 73,
      },
      {
        id: "lum-60cm",
        vid: "DEMO-VID-LUM-60",
        sku: "LUM-LED-SENSOR-60",
        nome: "Kit 2 Barras 40cm",
        precoUsd: 8.1,
        estoque: 36,
      },
    ],
  },
  {
    id: "inf-dig-pneu",
    pid: "DEMO-PID-INF-DIG-PNEU",
    sku: "INF-DIG-PNEU",
    titulo: "Compressor de Ar Portátil Digital Sem Fio 150 PSI",
    categoria: "Ferramentas & Garagem",
    descricaoCurta:
      "Calibra pneus de carro, moto, bike e bolas com parada automática na pressão programada e lanterna LED.",
    descricaoCompleta:
      "Item indispensável no porta-malas. Basta definir a pressão desejada em PSI ou BAR no visor digital e o compressor interrompe o enchimento automaticamente ao atingir o valor exato. Também funciona como powerbank de emergência e lanterna LED com modo SOS.",
    especificacoes: [
      "Pressão máxima: 150 PSI com sensor digital de alta precisão",
      "Modos pré-definidos: Carro, Moto, Bicicleta e Bola",
      "Extras: Lanterna LED de emergência + saída USB powerbank",
      "Acompanha: Mangueira trançada, 4 adaptadores de bico, cabo USB-C e bolsa",
    ],
    imagemPrincipal: "/images/products/inflador-digital.jpg",
    precoUsd: 13.8,
    freteEstimadoUsd: 5.2,
    prazoEntrega: "13 a 24 dias corridos",
    avaliacao: 4.9,
    totalAvaliacoes: 146,
    destaque: true,
    badge: "Alta Demanda",
    variantes: [
      {
        id: "inf-std",
        vid: "DEMO-VID-INF-STD",
        sku: "INF-DIG-PNEU-STD",
        nome: "Padrão 150 PSI (Sem Fio)",
        precoUsd: 13.8,
        estoque: 33,
      },
      {
        id: "inf-dual",
        vid: "DEMO-VID-INF-DUAL",
        sku: "INF-DIG-PNEU-DUAL",
        nome: "Dual Power (Bateria + Cabo 12V)",
        precoUsd: 16.2,
        estoque: 21,
      },
    ],
  },
];

export function getDemoProducts(runtime?: EffectiveStoreRuntime): Product[] {
  const pricingOverrides = runtime
    ? {
        cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
        margemLucro: runtime.settings.profitMarginPercent / 100,
        icmsRate: runtime.settings.icmsRatePercent / 100,
      }
    : {};

  const mapped: Product[] = DEMO_SEEDS.map((seed) => {
    const basePricing = calcularPrecoBrasil(seed.precoUsd, {
      ...pricingOverrides,
      freteEstimadoUsd: seed.freteEstimadoUsd ?? runtime?.settings.estimatedShippingUsd,
    });

    const variantes = seed.variantes.map((v) => {
      const vPricing = calcularPrecoBrasil(v.precoUsd, {
        ...pricingOverrides,
        freteEstimadoUsd: seed.freteEstimadoUsd ?? runtime?.settings.estimatedShippingUsd,
      });
      return {
        id: v.id,
        vid: v.vid,
        sku: v.sku,
        nome: v.nome,
        imagem: seed.imagemPrincipal,
        precoUsd: v.precoUsd,
        precoBrl: vPricing.precoSugeridoBrl,
        estoque: v.estoque,
        pricing: vPricing,
      };
    });

    const estoqueTotal = variantes.reduce((acc, item) => acc + item.estoque, 0);

    return {
      id: seed.id,
      pid: seed.pid,
      sku: seed.sku,
      titulo: seed.titulo,
      categoria: seed.categoria,
      descricaoCurta: seed.descricaoCurta,
      descricaoCompleta: seed.descricaoCompleta,
      especificacoes: seed.especificacoes,
      imagemPrincipal: seed.imagemPrincipal,
      galeria: [seed.imagemPrincipal],
      precoUsd: seed.precoUsd,
      precoBrl: variantes[0]?.precoBrl ?? basePricing.precoSugeridoBrl,
      precoOriginalBrl: variantes[0]?.pricing.precoOriginalBrl ?? basePricing.precoOriginalBrl,
      estoqueTotal,
      prazoEntrega: seed.prazoEntrega,
      avaliacao: seed.avaliacao,
      totalAvaliacoes: seed.totalAvaliacoes,
      destaque: seed.destaque,
      badge: seed.badge,
      fonte: "demo",
      pricing: variantes[0]?.pricing ?? basePricing,
      variantes,
    };
  });

  // Ordena priorizando a ordem das categorias definidas no Painel do Gestor
  const priorityNames = (runtime?.settings.priorityCategories || [])
    .map((id) => getPresetById(id)?.nomePt.toLowerCase())
    .filter((n): n is string => Boolean(n));

  if (priorityNames.length > 0) {
    mapped.sort((a, b) => {
      const idxA = priorityNames.indexOf(a.categoria.toLowerCase());
      const idxB = priorityNames.indexOf(b.categoria.toLowerCase());
      const rankA = idxA === -1 ? 999 : idxA;
      const rankB = idxB === -1 ? 999 : idxB;
      return rankA - rankB;
    });
  }

  return mapped;
}

export function getDemoProductById(
  idOrSku: string,
  runtime?: EffectiveStoreRuntime
): Product | undefined {
  const normalized = idOrSku.toLowerCase();
  return getDemoProducts(runtime).find(
    (p) =>
      p.id.toLowerCase() === normalized ||
      p.pid.toLowerCase() === normalized ||
      p.sku.toLowerCase() === normalized
  );
}

export function getDemoFreightOptions(subtotalBrl: number, freeThresholdBrl: number): FreightOption[] {
  const qualifiesFree = subtotalBrl >= freeThresholdBrl;
  return [
    {
      id: "cjpacket-br-standard",
      nome: qualifiesFree
        ? "CJPacket Brasil Standard (Frete Grátis)"
        : "CJPacket Brasil Standard (Impostos Inclusos)",
      transportadoraCJ: "CJPacket Ordinary",
      prazoDias: "14 a 24 dias corridos",
      valorUsd: qualifiesFree ? 0 : 3.4,
      valorBrl: qualifiesFree ? 0 : 19.9,
      gratis: qualifiesFree,
      fonte: "demo",
    },
    {
      id: "cjpacket-br-express",
      nome: "CJPacket Brasil Prioritário (Linha Direta)",
      transportadoraCJ: "CJPacket YT Ordinary",
      prazoDias: "10 a 16 dias corridos",
      valorUsd: 6.2,
      valorBrl: 34.9,
      gratis: false,
      fonte: "demo",
    },
  ];
}
