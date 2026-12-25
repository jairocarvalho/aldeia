/** Espelha packages/server/src/combat/sdDamage74.ts (fonte da verdade + testes no server). */

export const SD_BASE_MIN = 130;
export const SD_BASE_MAX = 170;

/** Dano de ataque em jogador (PvP) = metade do PvE no 7.4 clássico. */
export const SD_PVP_DAMAGE_FACTOR = 0.5;

export const PALADIN_SD_MIN_MAGIC_LEVEL = 15;

export function magicPower74(
  magicLevel: number,
  characterLevel: number,
): number {
  return magicLevel * 3 + characterLevel * 2;
}

export function isMageVocation(vocation: string): boolean {
  const v = vocation.toLowerCase();
  return v.includes("sorcerer") || v.includes("druid");
}

export function isSorcererVocation(vocation: string): boolean {
  return vocation.toLowerCase().includes("sorcerer");
}

export function isDruidVocation(vocation: string): boolean {
  return vocation.toLowerCase().includes("druid");
}

export function isPaladinVocation(vocation: string): boolean {
  return vocation.toLowerCase().includes("paladin");
}

export function qualifiesForDamageTab(member: {
  vocation: string;
  magicLevel: number | null | undefined;
}): boolean {
  if (isMageVocation(member.vocation)) return true;
  if (!isPaladinVocation(member.vocation)) return false;
  const ml = member.magicLevel;
  return ml != null && ml >= PALADIN_SD_MIN_MAGIC_LEVEL;
}

export function computeSdDamage74Pve(
  characterLevel: number,
  magicLevel: number,
): { min: number; max: number; avg: number } {
  const mp = magicPower74(magicLevel, characterLevel);
  if (mp < 100) {
    return {
      min: SD_BASE_MIN,
      max: SD_BASE_MAX,
      avg: (SD_BASE_MIN + SD_BASE_MAX) / 2,
    };
  }
  const min = Math.floor((SD_BASE_MIN * mp) / 100);
  const max = Math.floor((SD_BASE_MAX * mp) / 100);
  return { min, max, avg: (min + max) / 2 };
}

export function computeSdDamage74OnPlayer(
  characterLevel: number,
  magicLevel: number,
): { min: number; max: number; avg: number } {
  const pve = computeSdDamage74Pve(characterLevel, magicLevel);
  const min = Math.floor(pve.min * SD_PVP_DAMAGE_FACTOR);
  const max = Math.floor(pve.max * SD_PVP_DAMAGE_FACTOR);
  return { min, max, avg: (min + max) / 2 };
}