export const BAZAAR_TYPES = [
  "all",
  "runes",
  "ammo",
  "bags",
  "weapons",
  "armors",
  "shields",
  "helmets_legs",
  "amulets",
  "rings",
  "boots",
  "gold",
  "others",
] as const;

export type BazaarType = (typeof BAZAAR_TYPES)[number];

export interface Listing {
  listingId: number;
  name: string;
  seller: string;
  totalPrice: number;
  perUnitText: string | null;
  perUnitPrice: number | null;
  perUnitKind: string | null;
  endsIn: string;
  url: string;
  imageUrl: string | null;
  spriteId: number | null;
}