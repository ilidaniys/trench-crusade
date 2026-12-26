/** Прогон партии без браузера: простой игрок покупает то, что быстрее окупается. npm run sim -- [лет] */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { act, blocked, cost, createGame, demanding, incomeDelta, report, tick, type Action, type Balance, type RoleId } from "../src/sim";

const dir = fileURLToPath(new URL("../../data/", import.meta.url));
const read = (f: string) => JSON.parse(readFileSync(dir + f, "utf8"));
const b = read("balance/development.json") as Balance;
const years = Number(process.argv[2] ?? 100);
const roles = Object.keys(b.roles) as RoleId[];

for (const player of ["florence", "portugal", "castile", "lithuania", "byzantium"]) {
  for (const active of [false, true]) {
    const g = createGame(b, read("map/provinces.json"), read("map/land.json"), read("map/cities.json"), 1400);
    g.player = player;
    const start = report(b, g, player);
    const used: Record<string, number> = {};
    let hungry = 0;
    const mine = g.cells.flatMap((c, i) => (c.owner === player ? [i] : []));
    for (let y = 0; y < years; y++) {
      for (const cell of demanding(b, g)) { act(b, g, { type: "liberty", cell }); used.liberty = (used.liberty ?? 0) + 1; }
      for (let n = 0; active && n < 10; n++) {
        const options: Action[] = mine.flatMap((cell): Action[] => [
          { type: "invest", cell }, { type: "promote", cell }, { type: "found", cell },
          ...roles.map((role): Action => ({ type: "role", cell, role })),
        ]).filter((a) => !blocked(b, g, a));
        const payback = (a: Action) => (a.type === "found" ? 20 : cost(b, g, a) / Math.max(0.001, incomeDelta(b, g, a)));
        const best = options.map((a) => ({ a, p: payback(a) })).sort((x, z) => x.p - z.p)[0];
        if (!best || best.p > 60) break;
        act(b, g, best.a);
        const key = best.a.type === "role" ? best.a.role : best.a.type;
        used[key] = (used[key] ?? 0) + 1;
      }
      tick(b, g);
      if (g.hungry) hungry++;
    }
    const end = report(b, g, player);
    const f = (x: number) => x.toFixed(1);
    console.log(`${player} (${mine.length}) ${active ? "играет" : "ждёт  "}: доход ${f(start.income)} → ${f(end.income)}, еда ${f(start.food)} → ${f(end.food)}, жителей ${f(start.pop)} → ${f(end.pop)}, денег ${f(g.money)}, голод ${hungry}`, JSON.stringify(used));
  }
}
