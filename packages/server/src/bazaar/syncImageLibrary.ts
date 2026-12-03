import { BAZAAR_TYPES, type BazaarType } from "./types.js";
import { fetchAllListingsForType } from "./fetch.js";
import type Database from "better-sqlite3";
import {
  itemImageLibraryStats,
  upsertItemImagesFromListings,
} from "../db/itemImages.js";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function syncImageLibraryFromTrade(
  database: Database.Database,
  options?: {
    types?: BazaarType[];
    delayMs?: number;
  },
): Promise<{ listings: number; upserts: number; libraryCount: number }> {
  const types = options?.types ?? [...BAZAAR_TYPES];
  const delayMs = options?.delayMs ?? 400;
  const all: Awaited<ReturnType<typeof fetchAllListingsForType>> = [];

  for (const type of types) {
    const listings = await fetchAllListingsForType(type, null);
    all.push(...listings);
    if (delayMs > 0) await delay(delayMs);
  }

  const seenListing = new Set<number>();
  const unique = all.filter((l) => {
    if (seenListing.has(l.listingId)) return false;
    seenListing.add(l.listingId);
    return true;
  });

  const upserts = upsertItemImagesFromListings(database, unique);
  const stats = itemImageLibraryStats(database);
  return {
    listings: unique.length,
    upserts,
    libraryCount: stats.count,
  };
}