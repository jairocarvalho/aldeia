import type { BazaarType, Listing } from "./types.js";
import { parseListingsFromHtml, parseTotalPages } from "./parse.js";
import {
  fetchAldeiaPage,
  BazaarFetchError,
  AldeiaFetchError,
} from "../http/aldeiaFetch.js";

const BASE_URL = "https://aldeiaonline.com/tradebazaar.php";

export { BazaarFetchError, AldeiaFetchError };

export async function fetchBazaarPage(
  type: BazaarType,
  page: number,
): Promise<string> {
  const url = new URL(BASE_URL);
  url.searchParams.set("type", type);
  url.searchParams.set("sort", "price");
  url.searchParams.set("dir", "asc");
  if (page > 1) url.searchParams.set("page", String(page));
  return fetchAldeiaPage(url);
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