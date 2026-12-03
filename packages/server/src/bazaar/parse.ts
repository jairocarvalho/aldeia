import * as cheerio from "cheerio";
import type { Listing } from "./types.js";
import { parseBrlPrice, parsePerUnit } from "./money.js";
import { absoluteImageUrl, spriteIdFromImageUrl } from "./images.js";

const BASE = "https://aldeiaonline.com";

export function parseListingsFromHtml(html: string): Listing[] {
  const $ = cheerio.load(html);
  const rows: Listing[] = [];

  $("table.bz-table.bz-list tr").each((_, el) => {
    if ($(el).hasClass("bz-head")) return;

    const viewHref = $(el).find("a.bz-view").attr("href");
    const idMatch =
      viewHref?.match(/item=(\d+)/) ??
      $(el).find(".bz-sub").text().match(/Listing\s+#(\d+)/);
    if (!idMatch) return;

    const listingId = parseInt(idMatch[1], 10);
    const name = $(el).find(".bz-name").text().trim();
    const seller = $(el).find(".ib-c-seller").text().trim();
    const priceText = $(el).find(".bz-price").text().trim();
    const totalPrice = parseBrlPrice(priceText);
    if (totalPrice === null) return;

    const perUnitEl = $(el).find(".bz-perunit");
    const perUnitText = perUnitEl.length
      ? perUnitEl.text().replace(/\s+/g, " ").trim()
      : null;
    let perUnitPrice: number | null = null;
    let perUnitKind: string | null = null;
    if (perUnitText) {
      const parsed = parsePerUnit(perUnitText);
      if (parsed) {
        perUnitPrice = parsed.price;
        perUnitKind = parsed.kind;
      }
    }

    const imgSrc = $(el).find(".ib-c-img img, td.ib-c-img img").attr("src");
    const imageUrl = absoluteImageUrl(imgSrc);
    const spriteId = spriteIdFromImageUrl(imageUrl);

    const endsIn = $(el).find(".bz-c-ends").text().trim();
    const url = viewHref?.startsWith("http")
      ? viewHref
      : `${BASE}/${viewHref?.replace(/^\//, "") ?? `tradebazaar.php?item=${listingId}`}`;

    rows.push({
      listingId,
      name,
      seller,
      totalPrice,
      perUnitText,
      perUnitPrice,
      perUnitKind,
      endsIn,
      url,
      imageUrl,
      spriteId,
    });
  });

  return rows;
}

export function parseTotalPages(html: string): number {
  const $ = cheerio.load(html);
  let max = 1;
  $("nav.pager a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const m = href.match(/page=(\d+)/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  const current = $("nav.pager .pager-current").text().trim();
  if (current) max = Math.max(max, parseInt(current, 10) || 1);
  return max;
}