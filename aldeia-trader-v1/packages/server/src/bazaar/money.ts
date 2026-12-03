export function parseBrlPrice(text: string): number | null {
  const m = text.replace(/\s/g, "").match(/R\$[\s\u00a0]*([\d.]+),(\d{2})/);
  if (!m) return null;
  const whole = m[1].replace(/\./g, "");
  return parseFloat(`${whole}.${m[2]}`);
}

/** Ex.: "1 rune = R$ 0,53", "1k = R$ 4,00", "100 bolts = R$ 1,15" */
export function parsePerUnit(text: string): {
  kind: string;
  price: number;
} | null {
  const normalized = text.replace(/\u00a0/g, " ").trim();
  const price = parseBrlPrice(normalized);
  if (price === null) return null;
  const kindMatch = normalized.match(/^(.+?)\s*=/);
  const kind = kindMatch ? kindMatch[1].trim() : "unit";
  return { kind, price };
}