// lib/utils/receipt.ts
// Comprovante de PIX enviado por imagem: os formatos aceitos e o teto de tamanho. Um
// lugar só para o day use, o aluguel de quadra e o comprovante do estorno não
// divergirem no que aceitam.

/** Tipo MIME aceito → extensão do arquivo no bucket `payment-receipts`. */
export const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** 5 MB: o texto de erro das telas diz "máx. 5MB". */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024
