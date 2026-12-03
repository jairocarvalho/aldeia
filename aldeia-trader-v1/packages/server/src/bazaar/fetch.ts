import type { BazaarType, Listing } from "./types.js";
import { parseListingsFromHtml, parseTotalPages } from "./parse.js";

const BASE_URL = "https://aldeiaonline.com/tradebazaar.php";

const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
};

export class BazaarFetchError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "BazaarFetchError";
  }
}

function cookieHeader(): string | undefined {
  const raw = process.env.BAZAAR_COOKIE?.trim();
  return raw || undefined;
}

export async function fetchBazaarPage(
  type: BazaarType,
  page: number,
): Promise<string> {
  const url = new URL(BASE_URL);
  url.searchParams.set("type", type);
  url.searchParams.set("sort", "price");
  url.searchParams.set("dir", "asc");
  if (page > 1) url.searchParams.set("page", String(page));

  const headers = { ...DEFAULT_HEADERS };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(url.toString(), { headers });
  if (!res.ok) {
    throw new BazaarFetchError(
      `HTTP ${res.status} ao buscar ${url.pathname}`,
      res.status,
    );
  }
  const text = await res.text();
  if (
    text.includes("cf-challenge") ||
    text.includes("Just a moment") ||
    text.includes("challenge-platform")
  ) {
    throw new BazaarFetchError(
      "Possível desafio Cloudflare — configure BAZAAR_COOKIE no .env",
      403,
    );
  }
  return text;
}

export async function fetchAllListingsForType(
  type: BazaarType,
  maxTotalPrice: number | null,
): Promise<Listing[]> {
  const all: Listing[] = [];
  const html1 = await fetchBazaarPage(type, 1);
  const page1 = parseListingsFromHtml(html1);
  all.push(...page1);

  if (maxTotalPrice !== null && page1.length > 0) {
    const maxOnPage = Math.max(...page1.map((l) => l.totalPrice));
    if (maxOnPage > maxTotalPrice && page1.every((l) => l.totalPrice > maxTotalPrice)) {
      return all.filter((l) => l.totalPrice <= maxTotalPrice);
    }
  }

  const totalPages = parseTotalPages(html1);
  for (let page = 2; page <= totalPages; page++) {
    const html = await fetchBazaarPage(type, page);
    const listings = parseListingsFromHtml(html);
    if (listings.length === 0) break;
    all.push(...listings);

    if (maxTotalPrice !== null) {
      const minOnPage = Math.min(...listings.map((l) => l.totalPrice));
      if (minOnPage > maxTotalPrice) break;
    }
  }

  return all;
}