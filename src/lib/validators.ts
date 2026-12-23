import { PUBLIC_CONFIG } from "./config";

export function formatarBRL(valor: number): string {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

export function formatarCPF(valor: string): string {
  const digits = apenasDigitos(valor).slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function formatarCEP(valor: string): string {
  const digits = apenasDigitos(valor).slice(0, 8);
  return digits.replace(/(\d{5})(\d)/, "$1-$2");
}

export function formatarTelefoneBR(valor: string): string {
  const digits = apenasDigitos(valor).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

/**
 * Validação real dos dígitos verificadores do CPF (exigido pela Receita Federal/CJ para envio ao Brasil)
 */
export function validarCPF(cpfRaw: string): boolean {
  const cpf = apenasDigitos(cpfRaw);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(cpf[i]) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== Number(cpf[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(cpf[i]) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  return resto === Number(cpf[10]);
}

export function validarCEP(cepRaw: string): boolean {
  return apenasDigitos(cepRaw).length === 8;
}

export function criarLinkWhatsApp(mensagem: string, numero?: string): string {
  const destino = apenasDigitos(numero || PUBLIC_CONFIG.whatsappNumber) || "5581999999999";
  return `https://wa.me/${destino}?text=${encodeURIComponent(mensagem)}`;
}

export function criarLinkWhatsAppStudio(mensagem: string): string {
  const destino =
    apenasDigitos(PUBLIC_CONFIG.studioWhatsappNumber || PUBLIC_CONFIG.whatsappNumber) ||
    "5581999999999";
  return `https://wa.me/${destino}?text=${encodeURIComponent(mensagem)}`;
}
