export const games = {
  poe1: {
    start: 1794596400,
    league: "Covens",
    root: "site/poe1/data",
    realm: "",
  },
  poe2: {
    start: 1797022800,
    league: "Conquerors of Wraeclast",
    root: "site/data",
    realm: "poe2/",
  },
};
export const GAME = globalThis.location?.pathname?.includes("/poe1/")
  ? "poe1"
  : "poe2";
export const START = games[GAME].start,
  HOUR = 3600,
  LEAGUE = games[GAME].league;
