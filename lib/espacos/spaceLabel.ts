/** Nome do espaço para telas e avisos; sem cadastro cai em "Espaço N" (nunca some o número). */
export function spaceLabel(names: Map<number, string>, court: number | null | undefined): string {
  if (court === null || court === undefined) return ''
  return names.get(court) ?? `Espaço ${court}`
}
