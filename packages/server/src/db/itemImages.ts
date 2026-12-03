import type Database from "better-sqlite3";
import type { Listing } from "../bazaar/types.js";
import {
  genericNameKey,
  nameKey,
  spriteIdFromImageUrl,
} from "../bazaar/images.js";

export const ITEM_IMAGES_DDL = `
CREATE TABLE IF NOT EXISTS item_images (
  name_key TEXT PRIMARY KEY,
  sprite_id INTEGER NOT NULL,
  image_url TEXT NOT NULL,
  sample_name TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_item_images_sprite ON item_images(sprite_id);
CREATE INDEX IF NOT EXISTS idx_item_images_pattern ON item_images(sample_name);
`;

export function runItemImageMigrations(database: Database.Database): void {
  database.exec(ITEM_IMAGES_DDL);
  const cols = database
    .prepare("PRAGMA table_info(current_matches)")
    .all() as { name: string }[];
  if (!cols.some((c) => c.name === "image_url")) {
    database.exec("ALTER TABLE current_matches ADD COLUMN image_url TEXT");
  }
}

export function upsertItemImagesFromListings(
  database: Database.Database,
  listings: Listing[],
): number {
  const stmt = database.prepare(
    `INSERT INTO item_images (name_key, sprite_id, image_url, sample_name, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(name_key) DO UPDATE SET
       sprite_id = excluded.sprite_id,
       image_url = excluded.image_url,
       sample_name = excluded.sample_name,
       updated_at = datetime('now')`,
  );
  let n = 0;
  const tx = database.transaction((rows: Listing[]) => {
    for (const listing of rows) {
      if (!listing.imageUrl) continue;
      const spriteId =
        listing.spriteId ?? spriteIdFromImageUrl(listing.imageUrl);
      if (spriteId == null) continue;
      const keys = new Set([nameKey(listing.name), genericNameKey(listing.name)]);
      for (const key of keys) {
        if (!key) continue;
        stmt.run(key, spriteId, listing.imageUrl, listing.name);
        n++;
      }
    }
  });
  tx(listings);
  return n;
}

export function lookupImageUrl(
  database: Database.Database,
  itemName: string,
  patternHint?: string,
): string | null {
  const exact = database
    .prepare("SELECT image_url FROM item_images WHERE name_key = ?")
    .get(nameKey(itemName)) as { image_url: string } | undefined;
  if (exact) return exact.image_url;

  const generic = database
    .prepare("SELECT image_url FROM item_images WHERE name_key = ?")
    .get(genericNameKey(itemName)) as { image_url: string } | undefined;
  if (generic) return generic.image_url;

  if (patternHint) {
    const like = database
      .prepare(
        `SELECT image_url FROM item_images
         WHERE sample_name LIKE '%' || ? || '%' COLLATE NOCASE
         ORDER BY length(sample_name) ASC LIMIT 1`,
      )
      .get(patternHint) as { image_url: string } | undefined;
    if (like) return like.image_url;
  }

  return null;
}

export function itemImageLibraryStats(database: Database.Database): {
  count: number;
  lastUpdated: string | null;
} {
  const row = database
    .prepare(
      "SELECT COUNT(*) as c, MAX(updated_at) as last_updated FROM item_images",
    )
    .get() as { c: number; last_updated: string | null };
  return { count: row.c, lastUpdated: row.last_updated };
}