/** Правила развития. Без рисования и без чисел: все числа в data/balance/development.json. */
import type balanceData from "../../data/balance/development.json";
import type { Province } from "./map";

export type Balance = typeof balanceData;
export type RoleId = keyof Balance["roles"];
export interface Land { id: string; fertility: number; ore: boolean; coast: boolean; neighbors: string[] }
export interface City { name: string; country: string; lon: number; lat: number; level: number; capital?: boolean }

export interface Cell {
  id: string;
  owner?: string;
  name: string;
  capital: boolean;
  fertility: number;
  ore: boolean;
  coast: boolean;
  neighbors: number[];
  pop: number;
  dev: number;
  level: number;
  /** Индекс ядра конгломерата; у самого ядра — его собственный индекс. */
  core: number | null;
  role: RoleId | null;
  /** Поля ядра: недовольство и число дарованных вольностей. */
  voice: number;
  liberties: number;
}

export interface Game { year: number; player: string | null; money: number; cells: Cell[]; hungry: boolean }
export interface Report { income: number; tax: number; roles: number; trade: number; food: number; pop: number }

export type Action =
  | { type: "invest" | "promote" | "found"; cell: number }
  | { type: "role"; cell: number; role: RoleId }
  | { type: "liberty" | "suppress" | "split"; cell: number };

export function createGame(b: Balance, provinces: Province[], land: Land[], cities: City[], year: number): Game {
  const index = new Map(provinces.map((p, i) => [p.id, i]));
  const landById = new Map(land.map((l) => [l.id, l]));
  const cells = provinces.map((p): Cell => {
    const l = landById.get(p.id);
    if (!l) throw new Error(`Нет данных о земле для ${p.id}. Запусти npm run gen:land`);
    return {
      id: p.id, owner: p.owner, name: `Земля ${p.id.slice(1)}`, capital: false,
      fertility: l.fertility, ore: l.ore, coast: l.coast, neighbors: l.neighbors.map((n) => index.get(n)!),
      pop: b.levels[0].startPop * l.fertility, dev: b.levels[0].startDev, level: 0,
      core: null, role: null, voice: 0, liberties: 0,
    };
  });
  // Город встаёт в ближайшую ещё не занятую провинцию своей страны.
  for (const city of cities) {
    let best = -1;
    let bestDistance = Infinity;
    provinces.forEach((p, i) => {
      if (p.owner !== city.country || cells[i].level > 0) return;
      const d = ((p.lon - city.lon) * Math.cos((city.lat * Math.PI) / 180)) ** 2 + (p.lat - city.lat) ** 2;
      if (d < bestDistance) [best, bestDistance] = [i, d];
    });
    if (best < 0) continue;
    const level = b.levels[city.level];
    Object.assign(cells[best], { name: city.name, capital: !!city.capital, level: city.level, pop: level.startPop, dev: level.startDev });
  }
  return { year, player: null, money: b.startMoney, cells, hungry: false };
}

export const members = (g: Game, core: number) => g.cells.flatMap((c, i) => (c.core === core && i !== core ? [i] : []));

export function cellFood(b: Balance, c: Cell): number {
  const land = b.food.land * c.fertility * b.levels[c.level].farmShare * (1 + c.dev * b.food.devBonus);
  const bonus = c.role === "grain" ? b.roles.grain.foodMultiplier : 1;
  return Math.min(land, c.pop * b.food.perWorker) * bonus - c.pop * b.food.perPerson;
}

const libertyFactor = (b: Balance, core: Cell) => Math.max(0, 1 - core.liberties * b.conglomerate.libertyIncomeLoss);
const cellTax = (b: Balance, c: Cell) => c.pop * b.levels[c.level].tax * (1 + c.dev * b.devTaxBonus);

export function roleIncome(b: Balance, g: Game, i: number): number {
  const c = g.cells[i];
  if (c.core === null || !c.role) return 0;
  const corePop = g.cells[c.core].pop;
  if (c.role === "port") return corePop * b.roles.port.perCorePop;
  if (c.role === "mine") return b.roles.mine.flat;
  if (c.role === "manufactory") {
    const mines = members(g, c.core).filter((m) => g.cells[m].role === "mine").length;
    return corePop * (b.roles.manufactory.perCorePop + mines * b.roles.manufactory.perMine);
  }
  return 0;
}

/** Годовой доход одной провинции без торговли едой. */
export function cellIncome(b: Balance, g: Game, i: number): number {
  const c = g.cells[i];
  return (cellTax(b, c) + roleIncome(b, g, i)) * (c.core === null ? 1 : libertyFactor(b, g.cells[c.core]));
}

export function report(b: Balance, g: Game, owner: string): Report {
  let tax = 0, roles = 0, food = 0, pop = 0;
  g.cells.forEach((c, i) => {
    if (c.owner !== owner) return;
    const role = c.core === null ? 0 : roleIncome(b, g, i) * libertyFactor(b, g.cells[c.core]);
    roles += role;
    tax += cellIncome(b, g, i) - role;
    food += cellFood(b, c);
    pop += c.pop;
  });
  const trade = food * (food < 0 ? b.food.importPrice : b.food.exportPrice);
  return { income: tax + roles + trade, tax, roles, trade, food, pop };
}

export function conglomerateIncome(b: Balance, g: Game, core: number): number {
  return [core, ...members(g, core)].reduce((sum, i) => sum + cellIncome(b, g, i), 0);
}

export function conglomerateKind(g: Game, core: number): string {
  const count = (r: RoleId) => members(g, core).filter((i) => g.cells[i].role === r).length;
  if (count("port") && count("manufactory")) return "торговый гигант";
  if (count("mine") && count("manufactory")) return "кузница державы";
  if (count("port")) return "морские ворота";
  if (count("university")) return "учёный центр";
  if (count("manufactory")) return "город мастеров";
  if (count("mine")) return "горный край";
  if (count("grain")) return "хлебный край";
  return "ещё не сложился";
}

export function cost(b: Balance, g: Game, a: Action): number {
  const c = g.cells[a.cell];
  switch (a.type) {
    case "invest": return Math.round(b.invest.baseCost + c.dev * b.invest.costPerDev);
    case "promote": return b.promotion[c.level]?.cost ?? 0;
    case "found": return b.conglomerate.cost;
    case "role": return b.conglomerate.roleCost;
    case "suppress": return Math.round(conglomerateIncome(b, g, a.cell) * b.conglomerate.suppressCostYears);
    default: return 0;
  }
}

/** Причина, по которой действие недоступно, или null. */
export function blocked(b: Balance, g: Game, a: Action): string | null {
  const c = g.cells[a.cell];
  if (!g.player || c.owner !== g.player) return "Это не твоя провинция";
  if (a.type === "invest" && c.dev >= b.devMax) return "Развитие на максимуме";
  if (a.type === "promote") {
    const need = b.promotion[c.level];
    if (!need) return "Уровень максимальный";
    if (c.role) return "Провинция занята районом";
    if (c.pop < need.pop && c.dev < need.dev) return `Нужно ${need.pop} тыс. жителей или развитие ${need.dev}`;
  }
  if (a.type === "found") {
    if (c.level < 2) return "Нужен большой город";
    if (c.core !== null) return "Уже в конгломерате";
  }
  if (a.type === "role") {
    if (c.level > 1) return "Большой город не станет районом";
    if (c.role) return "Район уже построен";
    if (coreFor(g, a.cell) === null) return "Рядом нет твоего конгломерата";
    const role = b.roles[a.role];
    if ("needs" in role && role.needs === "coast" && !c.coast) return "Нужен берег";
    if ("needs" in role && role.needs === "ore" && !c.ore) return "Здесь нет руды";
  }
  if ((a.type === "liberty" || a.type === "suppress" || a.type === "split") && c.core !== a.cell) return "Это не ядро конгломерата";
  if (g.money < cost(b, g, a)) return "Не хватает денег";
  return null;
}

/** Ядро, к которому присоединится район: самое населённое из соседних. */
export function coreFor(g: Game, cell: number): number | null {
  const c = g.cells[cell];
  const cores = c.neighbors.filter((n) => g.cells[n].core === n && g.cells[n].owner === c.owner);
  return cores.length ? cores.reduce((x, y) => (g.cells[y].pop > g.cells[x].pop ? y : x)) : null;
}

function mutate(b: Balance, g: Game, a: Action): void {
  const c = g.cells[a.cell];
  const all = c.core === a.cell ? [a.cell, ...members(g, a.cell)] : [];
  if (a.type === "invest") c.dev = Math.min(b.devMax, c.dev + b.invest.dev);
  if (a.type === "promote") c.level++;
  if (a.type === "found") c.core = a.cell;
  if (a.type === "role") Object.assign(c, { core: coreFor(g, a.cell), role: a.role });
  if (a.type === "liberty") Object.assign(c, { liberties: c.liberties + 1, voice: 0 });
  if (a.type === "suppress") {
    c.voice = b.conglomerate.suppressVoice;
    for (const i of all) g.cells[i].dev = Math.max(0, g.cells[i].dev - b.conglomerate.suppressDevLoss);
  }
  if (a.type === "split") for (const i of all) Object.assign(g.cells[i], { core: null, role: null, voice: 0, liberties: 0 });
}

export function act(b: Balance, g: Game, a: Action): string | null {
  const reason = blocked(b, g, a);
  if (reason) return reason;
  g.money -= cost(b, g, a);
  mutate(b, g, a);
  return null;
}

/** Насколько действие меняет годовой доход прямо сейчас, без учёта будущего роста. */
export function incomeDelta(b: Balance, g: Game, a: Action): number {
  if (!g.player) return 0;
  const copy: Game = { ...g, cells: g.cells.map((c) => ({ ...c })) };
  mutate(b, copy, a);
  return report(b, copy, g.player).income - report(b, g, g.player).income;
}

export const demanding = (b: Balance, g: Game) =>
  g.cells.flatMap((c, i) => (c.core === i && c.owner === g.player && c.voice >= b.conglomerate.maxVoice ? [i] : []));

export function tick(b: Balance, g: Game): void {
  const total = g.player ? report(b, g, g.player) : null;
  if (total) g.money += total.income;
  g.hungry = g.money < 0;
  if (g.hungry) g.money = 0;
  for (const c of g.cells) {
    if (!c.owner) continue;
    const cap = b.levels[c.level].popCap * c.fertility * (1 + c.dev * b.devCapBonus);
    if (c.owner === g.player && g.hungry && cellFood(b, c) < 0) c.pop *= 1 - b.starvation;
    else {
      const free = c.core === null ? 1 : 1 + g.cells[c.core].liberties * b.conglomerate.libertyGrowth;
      c.pop += c.pop * b.growth * (1 - c.pop / cap) * free;
    }
  }
  g.cells.forEach((c, i) => {
    if (c.core !== i) return;
    const parts = members(g, i);
    const universities = parts.filter((m) => g.cells[m].role === "university").length;
    for (const m of [i, ...parts]) g.cells[m].dev = Math.min(b.devMax, g.cells[m].dev + universities * b.roles.university.devPerYear);
    const share = total ? (c.pop + parts.reduce((s, m) => s + g.cells[m].pop, 0)) / total.pop : 0;
    if (parts.length) c.voice = Math.min(b.conglomerate.maxVoice, c.voice + parts.length * b.conglomerate.voicePerRole + share * b.conglomerate.voicePerShare);
  });
  g.year++;
}
