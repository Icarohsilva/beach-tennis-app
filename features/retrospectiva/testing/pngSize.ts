// Lê largura e altura do cabeçalho IHDR de um PNG, sem decodificar a imagem.
// Layout: 8 bytes de assinatura, 4 de tamanho do chunk, 4 de "IHDR", e então
// largura (offset 16) e altura (offset 20), ambas uint32 big-endian.
export function readPngSize(buf: ArrayBuffer): { width: number; height: number } {
  const view = new DataView(buf)
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  }
}
