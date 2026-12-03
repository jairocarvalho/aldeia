import type { Listing } from "./types.js";

const SITE = "https://aldeiaonline.com";

export function absoluteImageUrl(src: string | undefined): string | null {
  if (!src?.trim()) return null;
  if (src.startsWith("http")) return src;
  const path = src.startsWith("/") ? src : `/${src}`;
  return `${SITE}${path}`;
}

export function spriteIdFromImageUrl(url: string | null): number | null {
  if (!url) return null;
  const m = url.match(/\/items\/(\d+)\.png/i);
  return m ? parseInt(m[1], 10) : null;
}

/** Chave para índice — nome exibido no bazar, minúsculo. */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Remove quantidade inicial para agrupar sprites semelhantes. */
export function genericNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^\d+\s+/, "")
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function listingImageFields(listing: Listing): {
  imageUrl: string | null;
  spriteId: number | null;
} {
  const imageUrl = listing.imageUrl ?? null;
  return {
    imageUrl,
    spriteId: listing.spriteId ?? spriteIdFromImageUrl(imageUrl),
  };
}