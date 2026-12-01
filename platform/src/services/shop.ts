import { db, now } from "../db.js";
import { jelly } from "./money.js";

export interface SkinRow {
  id: string;
  name: string;
  rarity: string;
  price_jelly: number;
  nft_edition: number | null;
  max_supply: number | null;
  active: number;
}

const SKINS: SkinRow[] = [
  {
    id: "moss_classic",
    name: "Moss Classic",
    rarity: "common",
    price_jelly: 0,
    nft_edition: null,
    max_supply: null,
    active: 1
  },
  {
    id: "neon_tide",
    name: "Neon Tide",
    rarity: "rare",
    price_jelly: jelly(2),
    nft_edition: null,
    max_supply: null,
    active: 1
  },
  {
    id: "lava_core",
    name: "Lava Core",
    rarity: "epic",
    price_jelly: jelly(5),
    nft_edition: null,
    max_supply: null,
    active: 1
  },
  {
    id: "aurora_bloom",
    name: "Aurora Bloom",
    rarity: "legendary",
    price_jelly: jelly(12),
    nft_edition: null,
    max_supply: null,
    active: 1
  },
  {
    id: "void_jelly",
    name: "Void Jelly",
    rarity: "mythic",
    price_jelly: 0,
    nft_edition: 1,
    max_supply: 5000,
    active: 0
  },
  {
    id: "founder_glow",
    name: "Founder Glow",
    rarity: "founder",
    price_jelly: 0,
    nft_edition: 1,
    max_supply: 500,
    active: 0
  }
];

/** Seed the catalog. Safe to call on every boot. */
export function seedSkins(): void {
  const statement = db.prepare(
    `INSERT INTO skins (id, name, rarity, price_jelly, nft_edition, max_supply, active)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO NOTHING`
  );

  for (const skin of SKINS) {
    statement.run(
      skin.id,
      skin.name,
      skin.rarity,
      skin.price_jelly,
      skin.nft_edition,
      skin.max_supply,
      skin.active
    );
  }
}

export function skinById(id: string): SkinRow | undefined {
  return db.prepare("SELECT * FROM skins WHERE id = ?").get(id) as SkinRow | undefined;
}

export function listSkins(): SkinRow[] {
  return db.prepare("SELECT * FROM skins ORDER BY price_jelly ASC, id ASC").all() as unknown as SkinRow[];
}

export function ownedSkinIds(userId: string): string[] {
  const rows = db
    .prepare("SELECT skin_id FROM user_skins WHERE user_id = ? ORDER BY acquired_at ASC")
    .all(userId) as Array<{ skin_id: string }>;
  return rows.map((row) => row.skin_id);
}

export function ownsSkin(userId: string, skinId: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM user_skins WHERE user_id = ? AND skin_id = ?").get(userId, skinId)
  );
}

export function grantSkin(userId: string, skinId: string, source: string): void {
  db.prepare(
    `INSERT INTO user_skins (user_id, skin_id, acquired_at, source)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, skin_id) DO NOTHING`
  ).run(userId, skinId, now(), source);
}
