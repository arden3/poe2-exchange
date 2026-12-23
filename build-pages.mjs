import fs from "node:fs";
import { games } from "./site/constants.mjs";
const page = fs.readFileSync("site/index.html", "utf8");
const poe1 = page
  .replace("PoE 2 Exchange", "PoE 1 Exchange")
  .replace(games.poe2.league, games.poe1.league)
  .replace(
    /<nav class="games"[\s\S]*?<\/nav>/,
    '<nav class="games" aria-label="Game"><a href="../">PoE 2</a><a href="./" aria-current="page">PoE 1</a></nav>',
  )
  .replace('href="orb.svg"', 'href="../orb.svg"')
  .replace('href="style.css"', 'href="../style.css"')
  .replace('src="app.mjs"', 'src="../app.mjs"')
  .replace("https://poe2db.tw/us/", "https://poedb.tw/us/Currency_Exchange")
  .replace("PoE2DB", "PoEDB");
if (!poe1.includes('href="../"') || !poe1.includes(games.poe1.league))
  throw Error("Check page template");
fs.writeFileSync("site/poe1/index.html", poe1);
