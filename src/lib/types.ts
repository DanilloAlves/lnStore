export type CatalogSource =
  | "cj"
  | "shopee"
  | "aliexpress"
  | "admitad"
  | "dhgate"
  | "banggood"
  | "1688"
  | "demo";
export type PaymentMethod = "pix" | "credit_card";
export type ShippingOrigin = "nacional" | "internacional";

export interface PricingBreakdown {
  custoProdutoUsd: number;
  freteEstimadoUsd: number;
  cotacaoUsdBrl: number;
  baseAduaneiraBrl: number;
  impostoImportacaoBrl: number;
  icmsBrl: number;
  impostosTotaisBrl: number;
  custoTotalComImpostosBrl: number;
  margemLucroPercent: number;
  precoSugeridoBrl: number;
  precoOriginalBrl: number;
}

export interface ProductVariant {
  id: string;
  vid: string;
  sku: string;
  nome: string;
  imagem: string;
  precoUsd: number;
  precoBrl: number;
  estoque: number;
  pricing: PricingBreakdown;
}

export interface Product {
  id: string;
  pid: string;
  sku: string;
  titulo: string;
  categoria: string;
  descricaoCurta: string;
  descricaoCompleta: string;
  especificacoes: string[];
  imagemPrincipal: string;
  galeria: string[];
  precoUsd: number;
  precoBrl: number;
  precoOriginalBrl: number;
  estoqueTotal: number;
  prazoEntrega: string;
  origemEnvio?: ShippingOrigin;
  prazoMinDias?: number;
  prazoMaxDias?: number;
  avaliacao: number;
  totalAvaliacoes: number;
  vendas?: number;
  manualCurated?: boolean;
  destaque?: boolean;
  badge?: string;
  fonte: CatalogSource;
  fornecedorNome?: string;
  fornecedorUrl?: string;
  linkAfiliado?: string;
  modoAfiliado?: boolean;
  comissaoEstimadaPercent?: number;
  custoMoeda?: "BRL" | "USD" | "CNY";
  custoOriginal?: number;
  pricing: PricingBreakdown;
  variantes: ProductVariant[];
}

export interface FreightOption {
  id: string;
  nome: string;
  transportadoraCJ: string;
  prazoDias: string;
  valorUsd: number;
  valorBrl: number;
  gratis?: boolean;
  fonte: CatalogSource;
}

export interface CartItem {
  productId: string;
  pid: string;
  vid: string;
  sku: string;
  titulo: string;
  varianteNome: string;
  imagem: string;
  precoBrl: number;
  precoUsd: number;
  quantidade: number;
  fonte: CatalogSource;
}

export interface CheckoutCustomer {
  nomeCompleto: string;
  email: string;
  whatsapp: string;
  cpf: string;
  cep: string;
  rua: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  estado: string;
}

export interface CreateOrderPayload {
  cliente: CheckoutCustomer;
  itens: CartItem[];
  frete: FreightOption;
  metodoPagamento?: PaymentMethod;
  observacoes?: string;
}

export interface PublicPaymentOptions {
  creditCardEnabled: boolean;
  mercadoPagoConfigured: boolean;
  maxInstallments: number;
  pixDiscountPercent: number;
}

export interface OrderRecord {
  orderNumber: string;
  createdAt: string;
  status:
    | "aguardando_pix"
    | "aguardando_cartao"
    | "pago_cartao"
    | "sincronizado_cj"
    | "em_transito"
    | "entregue";
  metodoPagamento: PaymentMethod;
  subtotalBrl: number;
  descontoPixBrl: number;
  freteBrl: number;
  totalBrl: number;
  freteSelecionado: FreightOption;
  cliente: CheckoutCustomer;
  itens: CartItem[];
  pixPayload: string;
  pixQrCodeDataUrl: string;
  mercadoPagoPreferenceId?: string | null;
  mercadoPagoInitPoint?: string | null;
  mercadoPagoPaymentId?: string | null;
  mercadoPagoStatus?: string | null;
  cjOrderId?: string | null;
  cjOrderStatus?: string | null;
  cjTrackingNumber?: string | null;
  cjSyncMessage: string;
  fonte: CatalogSource;
}

export interface TrackingEvent {
  data: string;
  local: string;
  descricao: string;
  concluido?: boolean;
}

export interface TrackingResult {
  codigo: string;
  orderNumber?: string;
  transportadora: string;
  statusAtual: string;
  previsaoEntrega?: string;
  origem: string;
  destino: string;
  fonte: CatalogSource;
  eventos: TrackingEvent[];
}
