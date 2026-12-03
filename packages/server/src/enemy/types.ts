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

export interface EnemyMember {
  name: string;
  rank: string;
  title: string | null;
  vocation: string;
  world: string;
  level: number;
  previousLevel: number | null;
  online: boolean;
  leveledUpAt: string | null;
  profileUrl: string;
  updatedAt: string;
}