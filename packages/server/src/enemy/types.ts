export interface GuildMemberRow {
  rank: string;
  name: string;
  title: string | null;
  level: number;
  vocation: string;
}

export interface OnlinePlayerRow {
  name: string;
  world: string;
  level: number;
  vocation: string;
}

export interface PowerGamerRow {
  name: string;
  world: string;
  level: number;
  vocation: string;
  gainedToday: number;
}

export interface DeathRow {
  victimName: string;
  victimLevel: number | null;
  killedAt: string;
  killerName: string;
  killerIsPlayer: boolean;
  world: string;
  victimProfileUrl: string;
  killerProfileUrl: string | null;
}

export interface ServerOnlinePlayer {
  name: string;
  vocation: string;
  world: string;
  level: number;
  previousLevel: number | null;
  online: boolean;
  hunting: boolean;
  gainedToday: number | null;
  huntingSince: string | null;
  leveledUpAt: string | null;
  diedAt: string | null;
  levelBeforeDeath: number | null;
  profileUrl: string;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
}

export interface ServerHuntingStats {
  online: number;
  hunting: number;
  unique: number;
}

export interface EnemyMember {
  guildName: string;
  name: string;
  rank: string;
  title: string | null;
  vocation: string;
  world: string;
  level: number;
  previousLevel: number | null;
  online: boolean;
  hunting: boolean;
  gainedToday: number | null;
  huntingSince: string | null;
  leveledUpAt: string | null;
  diedAt: string | null;
  levelBeforeDeath: number | null;
  profileUrl: string;
  updatedAt: string;
  inRoster: boolean;
  offRosterAt: string | null;
  magicLevel: number | null;
}