/**
 * Product catalog: games and their top-up packages.
 *
 * SAMPLE DATA — replace names, packages and prices with your own before going
 * live, and check each game publisher's terms on reselling in-game currency.
 * Prices are in Thai baht (whole baht). Package ids must stay stable once
 * orders exist, because orders store them.
 */
export type Package = {
  id: string;
  label: string;
  price: number;
  /** Optional crossed-out price to show a discount. */
  fullPrice?: number;
};

export type Game = {
  id: string;
  name: string;
  /** Short text on the game tile (e.g. an abbreviation). */
  badge: string;
  /** Tile accent color. */
  color: string;
  /** Label for the player id field. */
  playerIdLabelTh: string;
  playerIdLabelEn: string;
  /** Set when the game also needs a server / zone id. */
  needsServer?: boolean;
  packages: Package[];
};

export const GAMES: Game[] = [
  {
    id: "game-a",
    name: "เกมตัวอย่าง A",
    badge: "A",
    color: "#22c55e",
    playerIdLabelTh: "ไอดีผู้เล่น (Player ID)",
    playerIdLabelEn: "Player ID",
    packages: [
      { id: "a-60", label: "60 คูปอง", price: 29, fullPrice: 35 },
      { id: "a-150", label: "150 คูปอง", price: 69, fullPrice: 79 },
      { id: "a-320", label: "320 คูปอง", price: 139, fullPrice: 159 },
      { id: "a-700", label: "700 คูปอง", price: 289, fullPrice: 329 },
    ],
  },
  {
    id: "game-b",
    name: "เกมตัวอย่าง B",
    badge: "B",
    color: "#f97316",
    playerIdLabelTh: "ไอดีผู้เล่น",
    playerIdLabelEn: "Player ID",
    packages: [
      { id: "b-100", label: "100 เพชร", price: 35 },
      { id: "b-310", label: "310 เพชร", price: 99 },
      { id: "b-520", label: "520 เพชร", price: 169 },
      { id: "b-1060", label: "1,060 เพชร", price: 329 },
    ],
  },
  {
    id: "game-c",
    name: "เกมตัวอย่าง C",
    badge: "C",
    color: "#3b82f6",
    playerIdLabelTh: "ไอดีผู้เล่น (UID)",
    playerIdLabelEn: "UID",
    needsServer: true,
    packages: [
      { id: "c-60", label: "60 คริสตัล", price: 30 },
      { id: "c-300", label: "300+30 คริสตัล", price: 149 },
      { id: "c-980", label: "980+110 คริสตัล", price: 449 },
      { id: "c-pass", label: "บัตรรายเดือน 30 วัน", price: 149 },
    ],
  },
];

export function findGame(gameId: string) {
  return GAMES.find((game) => game.id === gameId) ?? null;
}

export function findPackage(gameId: string, packageId: string) {
  const game = findGame(gameId);
  const pack = game?.packages.find((p) => p.id === packageId) ?? null;
  return game && pack ? { game, pack } : null;
}
