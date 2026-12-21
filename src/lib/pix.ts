import QRCode from "qrcode";

function sanitizeAscii(input: string, maxLength: number): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 .,-]/g, "")
    .trim()
    .slice(0, maxLength);
}

function emvField(id: string, value: string): string {
  const length = value.length.toString().padStart(2, "0");
  return `${id}${length}${value}`;
}

/**
 * CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) exigido pelo padrão Pix EMVCo
 */
function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface PixCodeInput {
  chavePix: string;
  nomeRecebedor: string;
  cidadeRecebedor: string;
  valorBrl: number;
  txid: string;
  descricao?: string;
}

/**
 * Gera payload Pix Copia e Cola (BR Code padrão Banco Central do Brasil)
 */
export function gerarPixCopiaECola(input: PixCodeInput): string {
  const gui = emvField("00", "br.gov.bcb.pix");
  const key = emvField("01", input.chavePix.trim());
  const desc = input.descricao
    ? emvField("02", sanitizeAscii(input.descricao, 40))
    : "";

  const merchantAccountInfo = emvField("26", `${gui}${key}${desc}`);
  const merchantName = sanitizeAscii(input.nomeRecebedor || "LNSTORE", 25).toUpperCase() || "LNSTORE";
  const merchantCity = sanitizeAscii(input.cidadeRecebedor || "RECIFE", 15).toUpperCase() || "RECIFE";
  const txidClean =
    input.txid
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 25) || "LNSTORE";

  const amountStr = Math.max(0.01, input.valorBrl).toFixed(2);

  const payloadSemCrc = [
    emvField("00", "01"), // Payload Format Indicator
    merchantAccountInfo,
    emvField("52", "0000"), // Merchant Category Code
    emvField("53", "986"), // BRL
    emvField("54", amountStr),
    emvField("58", "BR"),
    emvField("59", merchantName),
    emvField("60", merchantCity),
    emvField("62", emvField("05", txidClean)),
    "6304",
  ].join("");

  const crc = crc16Ccitt(payloadSemCrc);
  return `${payloadSemCrc}${crc}`;
}

export async function gerarPixQrCodeDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 280,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
