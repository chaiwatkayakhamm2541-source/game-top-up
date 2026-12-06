import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_SETTINGS, type ShopData } from "./types";

const ShopContext = createContext<ShopData>({ settings: DEFAULT_SETTINGS, games: [] });

export function ShopDataProvider({ value, children }: { value: ShopData; children: ReactNode }) {
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

/** Shop settings + visible games, loaded once by the root route. */
export function useShop() {
  const data = useContext(ShopContext);
  return {
    ...data,
    findGame: (id: string) => data.games.find((game) => game.id === id) ?? null,
  };
}
