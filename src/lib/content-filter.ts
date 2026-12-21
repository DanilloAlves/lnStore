/**
 * Filtro permanente contra conteúdo adulto, sexshop, erótico e itens sensíveis,
 * além de categorias prioritárias pré-mapeadas para busca segura na CJ Dropshipping.
 */

export interface PriorityCategoryPreset {
  id: string;
  nomePt: string;
  descricao: string;
  cjKeywords: string[];
  ptKeywords: string[];
}

export const PRIORITY_CATEGORY_PRESETS: PriorityCategoryPreset[] = [
  {
    id: "automotivo",
    nomePt: "Automotivo",
    descricao: "Suportes magnéticos, aspiradores veiculares, organizadores e acessórios de carro",
    cjKeywords: ["car phone holder", "car vacuum cleaner", "car organizer"],
    ptKeywords: ["suporte magnetico veicular", "aspirador portatil carro", "organizador carro"],
  },
  {
    id: "casa-organizacao",
    nomePt: "Casa & Organização",
    descricao: "Organizadores giratórios, caixas acrílicas, utilidades para cozinha e armários",
    cjKeywords: ["kitchen organizer", "fridge organizer", "storage organizer"],
    ptKeywords: ["organizador giratorio cozinha", "organizador geladeira acrilico", "caixa organizadora"],
  },
  {
    id: "ferramentas-garagem",
    nomePt: "Ferramentas & Garagem",
    descricao: "Lavadoras portáteis, infladores digitais, chaves e ferramentas práticas",
    cjKeywords: ["portable pressure washer", "tire inflator", "cordless screwdriver"],
    ptKeywords: ["lavadora alta pressao portatil bateria", "compressor ar portatil pneu", "parafusadeira sem fio"],
  },
  {
    id: "iluminacao-smart",
    nomePt: "Iluminação & Smart Home",
    descricao: "Barras LED com sensor de presença, luminárias magnéticas e automação",
    cjKeywords: ["motion sensor led light", "magnetic led light bar", "desk lamp"],
    ptKeywords: ["luminaria led sensor presenca", "barra led magnetica recarregavel", "luminaria mesa led"],
  },
  {
    id: "tech-escritorio",
    nomePt: "Tech & Escritório",
    descricao: "Suportes de notebook, organizadores de cabos, hubs USB-C e gadgets",
    cjKeywords: ["laptop stand", "desk organizer", "usb c hub"],
    ptKeywords: ["suporte notebook aluminio", "hub usb c", "organizador mesa escritorio"],
  },
  {
    id: "cozinha-pratica",
    nomePt: "Cozinha Prática",
    descricao: "Mini processadores, borrifadores de azeite, seladores e utensílios modernos",
    cjKeywords: ["olive oil sprayer", "mini electric garlic chopper", "bag sealer"],
    ptKeywords: ["borrifador azeite spray", "mini processador eletrico usb", "seladora saco plastico"],
  },
  {
    id: "pet-shop",
    nomePt: "Pet Shop",
    descricao: "Escovas tira-pelos, comedouros, garrafas portáteis e brinquedos pet",
    cjKeywords: ["pet grooming brush", "portable dog water bottle", "pet hair remover"],
    ptKeywords: ["escova tira pelos pet vapor", "garrafa agua portatil cachorro", "comedouro pet"],
  },
  {
    id: "esporte-bem-estar",
    nomePt: "Esporte & Bem-Estar",
    descricao: "Garrafas térmicas, faixas elásticas e acessórios fitness",
    cjKeywords: ["insulated water bottle", "resistance bands fitness", "jump rope digital"],
    ptKeywords: ["garrafa termica inox academia", "kit elastico treino", "pistola massageadora"],
  },
];

export const DEFAULT_PRIORITY_CATEGORY_IDS = [
  "automotivo",
  "casa-organizacao",
  "ferramentas-garagem",
];

// Palavras bloqueadas com correspondência de palavra inteira (\b...\b) para evitar falsos positivos (ex.: "unisex")
const ADULT_EXACT_WORDS = [
  "sex",
  "sexy",
  "sexshop",
  "erotic",
  "erotica",
  "adult",
  "nsfw",
  "xxx",
  "porn",
  "hentai",
  "bdsm",
  "bondage",
  "fetish",
  "dildo",
  "dildos",
  "vibrator",
  "vibrators",
  "vibrating",
  "masturbator",
  "masturbation",
  "masturbate",
  "butt",
  "anal",
  "penis",
  "vagina",
  "vaginal",
  "clitoris",
  "clitoral",
  "nipple",
  "nipples",
  "lingerie",
  "babydoll",
  "boudoir",
  "crotchless",
  "thong",
  "g-string",
  "gstring",
  "bodystocking",
  "fishnet",
  "chastity",
  "handcuff",
  "handcuffs",
  "whip",
  "spanking",
  "blindfold",
  "lubricant",
  "lube",
  "condom",
  "condoms",
  "aphrodisiac",
  "prostate",
  "kegel",
  "sensual",
  "seductive",
  "naughty",
  "intimate",
  "pleasure",
  "orgasm",
  "g-spot",
  "gspot",
  "cock",
  "pussy",
  "boobs",
  "breast pump",
  "sex toy",
  "sex toys",
  "adult toy",
  "adult toys",
  "love toy",
  "love egg",
  "bullet massager",
  "wand massager",
  "rabbit massager",
  "butt plug",
  "cock ring",
  "penis ring",
  "penis sleeve",
  "sex doll",
  "love doll",
  "fleshlight",
  "pocket pussy",
  "nipple cover",
  "nipple clamps",
  "see through",
  "see-through",
  "sheer mesh",
  "erotic underwear",
  "sexy underwear",
  "sexy sleepwear",
  "sexy nightwear",
  "sexy pajamas",
  "sexy cosplay",
  "sexy costume",
  "adult game",
  "couple game",
  "sex dice",
  "sex swing",
  "sex pillow",
  "sex furniture",
  "erotico",
  "erotica",
  "vibrador",
  "consolador",
  "algema",
  "fantasia sensual",
  "lubrificante intimo",
];

// Substrings inequívocas (podem casar dentro de palavras compostas sem risco de falso positivo)
const ADULT_SUBSTRINGS = [
  "sexshop",
  "sex-shop",
  "dildo",
  "vibrator",
  "masturbat",
  "bdsm",
  "bondage",
  "fetish",
  "lingerie",
  "crotchless",
  "bodystocking",
  "clitor",
  "buttplug",
  "fleshlight",
  "chastity",
  "hentai",
  "vibrador",
  "consolador",
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ADULT_REGEX_LIST = ADULT_EXACT_WORDS.map(
  (word) => new RegExp(`\\b${escapeRegex(normalizeText(word))}\\b`, "i")
);

/**
 * Retorna true se o produto deve ser BLOQUEADO (conteúdo adulto/sexshop ou palavra bloqueada pelo gestor)
 */
export function isBlockedProductContent(
  fields: Array<string | undefined | null>,
  extraBlockedKeywords: string[] = []
): boolean {
  const combined = normalizeText(fields.filter(Boolean).join(" "));
  if (!combined) return false;

  // 1. Substrings inequívocas de conteúdo adulto
  for (const sub of ADULT_SUBSTRINGS) {
    if (combined.includes(sub)) return true;
  }

  // 2. Palavras/expressões exatas de conteúdo adulto
  for (const rx of ADULT_REGEX_LIST) {
    if (rx.test(combined)) return true;
  }

  // 3. Palavras extras bloqueadas pelo gestor no /admin
  for (const rawWord of extraBlockedKeywords) {
    const clean = normalizeText(rawWord);
    if (clean.length < 2) continue;
    const rx = new RegExp(`\\b${escapeRegex(clean)}\\b`, "i");
    if (rx.test(combined)) return true;
  }

  return false;
}

export function getPresetById(id: string): PriorityCategoryPreset | undefined {
  return PRIORITY_CATEGORY_PRESETS.find((preset) => preset.id === id);
}
