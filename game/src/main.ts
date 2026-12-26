import { geoPath } from "d3-geo";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomTransform } from "d3-zoom";
import balance from "../../data/balance/development.json";
import cityData from "../../data/map/cities.json";
import worldData from "../../data/map/countries.json";
import landData from "../../data/map/land.json";
import mapConfig from "../../data/map/map.json";
import provinceData from "../../data/map/provinces.json";
import { drawDevelopment } from "./cities";
import { buildMap, countryLabels, type MapConfig, type Province, type World } from "./map";
import { drawMap, type UiState } from "./render";
import {
  act, blocked, cellFood, cellIncome, conglomerateIncome, conglomerateKind, coreFor, cost, createGame, demanding,
  incomeDelta, members, report, tick, type Action, type City, type Land, type RoleId,
} from "./sim";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("map");
const ctx = canvas.getContext("2d")!;
const provinces = provinceData as Province[];
const map = buildMap(mapConfig as MapConfig, provinces, worldData as unknown as World);
const labels = countryLabels(map);
const landPath = new Path2D();
geoPath(map.projection, landPath as unknown as CanvasRenderingContext2D)(map.land);
const hitCtx = document.createElement("canvas").getContext("2d")!;

const game = createGame(balance, provinces, landData as Land[], cityData as City[], worldData.year);
const ui: UiState = { hover: null, selected: null };
const speeds = [0, 1, 4];
let speed = 0;
let transform: ZoomTransform = zoomIdentity;
let frame = 0;
let pressing = false;
const log: string[] = [];

const country = (id?: string) => (id ? (map.countries.get(id)?.name ?? id) : "Ничья земля");
const n1 = (x: number) => x.toLocaleString("ru", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const signed = (x: number) => (x >= 0 ? "+" : "−") + n1(Math.abs(x));

function draw(): void {
  frame = 0;
  const view = { k: transform.k, x: transform.x, y: transform.y, dpr: window.devicePixelRatio || 1, width: canvas.clientWidth, height: canvas.clientHeight };
  drawMap(ctx, map, landPath, labels, view, ui, () => drawDevelopment(ctx, map, landPath, view, game));
}
const requestDraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

/** Меняет разметку, только если она другая: иначе кнопка исчезала бы под курсором. */
const shown = new Map<string, string>();
function put(id: string, html: string): void {
  if (shown.get(id) === html) return;
  shown.set(id, html);
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.do;
  el(id).innerHTML = html;
  if (focused) el(id).querySelector<HTMLElement>(`[data-do='${focused}']`)?.focus();
}

function button(title: string, action: Action, note = ""): string {
  const reason = blocked(balance, game, action);
  const price = cost(balance, game, action);
  const delta = incomeDelta(balance, game, action);
  let effect = "";
  if (action.type === "invest" || action.type === "promote" || action.type === "role") {
    effect = `Доход сразу: ${signed(delta)} в год`;
    if (delta > 0.05) effect += `, окупится за ${Math.ceil(price / delta)} лет`;
  }
  const details = [reason, note, reason && reason !== "Не хватает денег" ? "" : effect].filter(Boolean);
  return `<button class="act" data-do='${JSON.stringify(action)}' ${reason ? "disabled" : ""}>${title}${price ? ` · ${price} монет` : ""}${details.map((d) => `<small>${d}</small>`).join("")}</button>`;
}

function sideHtml(): string {
  const i = ui.selected;
  if (i === null) {
    return game.player
      ? "<h2>Выбери провинцию</h2><p>Вложись в развитие, подними село до города или собери конгломерат вокруг большого города.</p>"
      : "<h2>Кем играем?</h2><p>Нажми на любую страну на карте.</p><p class='dim'>Для первой партии подойдёт страна на 8–20 провинций: Португалия, Кастилия, Польша.</p>";
  }
  const c = game.cells[i];
  const parts = [`<h2>${c.name}</h2>`, `<p class="dim">${country(c.owner)} · ${balance.levels[c.level].name}${c.capital ? ", столица" : ""}</p>`];
  if (!c.owner) return parts.join("") + "<p>Здесь никто не правит.</p>";
  parts.push(
    `<p>Жителей: ${n1(c.pop)} тыс. · Развитие: ${Math.round(c.dev)}</p>`,
    `<p>Доход: ${n1(cellIncome(balance, game, i))} · Еда: ${signed(cellFood(balance, c))}</p>`,
    `<p class="dim">Плодородие ${Math.round(c.fertility * 100)}%${c.coast ? " · берег" : ""}${c.ore ? " · руда" : ""}</p>`,
  );
  if (!game.player) return parts.join("") + `<button class="act on" data-play="${c.owner}">Играть за страну: ${country(c.owner)}</button>`;
  if (c.owner !== game.player) return parts.join("");
  parts.push("<h3>Провинция</h3>", button(`Вложиться: +${balance.invest.dev} к развитию`, { type: "invest", cell: i }));
  if (c.level < 2) parts.push(button(`Поднять: ${balance.levels[c.level + 1].name.toLowerCase()}`, { type: "promote", cell: i }, "Людей поместится больше, а полей станет меньше"));
  if (c.level === 2 && c.core === null) parts.push("<h3>Конгломерат</h3>", button("Собрать конгломерат", { type: "found", cell: i }, "Соседние провинции смогут стать районами"));
  if (c.core === i) {
    const all = members(game, i);
    parts.push(
      `<h3>Конгломерат: ${conglomerateKind(game, i)}</h3>`,
      `<p>Районов: ${all.length} · Доход: ${n1(conglomerateIncome(balance, game, i))}</p>`,
      `<p>Недовольство: ${Math.round(c.voice)} из ${balance.conglomerate.maxVoice} · Вольностей: ${c.liberties}</p>`,
      all.length ? "" : "<p class='dim'>Выбери соседнюю провинцию и построй в ней район.</p>",
    );
  }
  if (c.role) parts.push(`<h3>Район: ${balance.roles[c.role].name}</h3><p>Работает на город ${game.cells[c.core!].name}.</p>`);
  const core = coreFor(game, i);
  if (core !== null && !c.role && c.level < 2) {
    parts.push(`<h3>Район для города ${game.cells[core].name}</h3>`);
    for (const role of Object.keys(balance.roles) as RoleId[]) parts.push(button(balance.roles[role].name, { type: "role", cell: i, role }, balance.roles[role].hint));
  }
  return parts.join("");
}

function render(): void {
  requestDraw();
  if (pressing) return;
  if (game.player) {
    const r = report(balance, game, game.player);
    put("stats", `<b>${country(game.player)}, ${game.year}</b><span>Монет: ${Math.floor(game.money)} (${signed(r.income)} в год)</span><span>Еда: ${signed(r.food)} (${r.food < 0 ? "закупка" : "продажа"} ${signed(r.trade)})</span><span>Жителей: ${Math.round(r.pop)} тыс.</span>${game.hungry ? "<b>Казна пуста, города голодают</b>" : ""}`);
    put("speed", speeds.map((s) => `<button data-speed="${s}" class="${s === speed ? "on" : ""}">${s === 0 ? "Пауза" : s === 1 ? "Идёт" : "Быстро"}</button>`).join(" "));
  } else put("stats", `<b>${worldData.year} год</b><span>Выбери страну</span>`);
  put("side", sideHtml());
  const core = demanding(balance, game)[0];
  el("event").hidden = core === undefined;
  if (core !== undefined) {
    const c = game.cells[core];
    const loss = Math.round(balance.conglomerate.libertyIncomeLoss * 100);
    put("event", `<h2>${c.name} требует вольностей</h2><p>Город и его районы дают ${n1(conglomerateIncome(balance, game, core))} монет в год и хотят распоряжаться ими сами.</p>${button("Уступить", { type: "liberty", cell: core }, `Доход конгломерата навсегда ниже на ${loss}%, зато он растёт быстрее`)}${button("Подавить", { type: "suppress", cell: core }, `Все районы и ядро теряют ${balance.conglomerate.suppressDevLoss} развития, требования вернутся раньше`)}${button("Распустить конгломерат", { type: "split", cell: core }, "Районы исчезнут, вложенные в них деньги не вернутся")}`);
  }
  el("log").hidden = log.length === 0;
  put("log", log.map((l) => `<p>${l}</p>`).join(""));
}

function note(text: string): void {
  log.unshift(`${game.year}: ${text}`);
  log.length = Math.min(log.length, 4);
}

const done: Record<Action["type"], (name: string) => string> = {
  invest: (n) => `${n}: вложились в развитие`,
  promote: (n) => `${n}: поселение выросло`,
  found: (n) => `${n}: собран конгломерат`,
  role: (n) => `${n}: построен район`,
  liberty: (n) => `${n}: дарованы вольности`,
  suppress: (n) => `${n}: недовольство подавлено`,
  split: (n) => `${n}: конгломерат распущен`,
};

document.addEventListener("pointerdown", () => { pressing = true; });
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => setTimeout(() => { pressing = false; }));
document.addEventListener("click", (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>("button");
  if (!target) return;
  pressing = false;
  if (target.dataset.play) {
    game.player = target.dataset.play;
    speed = 0;
  }
  if (target.dataset.speed) speed = Number(target.dataset.speed);
  if (target.dataset.do) {
    const action = JSON.parse(target.dataset.do) as Action;
    if (act(balance, game, action) === null) note(done[action.type](game.cells[action.cell].name));
  }
  render();
});

let elapsed = 0;
setInterval(() => {
  if (!game.player || !speed || demanding(balance, game).length) return;
  elapsed += speed * 0.25;
  if (elapsed < 1) return;
  elapsed = 0;
  tick(balance, game);
  render();
}, 250);

function provinceAt(clientX: number, clientY: number): number | null {
  const [x, y] = transform.invert([clientX, clientY]);
  if (x < 0 || y < 0 || x > map.width || y > map.height || !hitCtx.isPointInPath(landPath, x, y)) return null;
  return map.delaunay.find(x, y);
}
canvas.addEventListener("pointermove", (event) => {
  const index = provinceAt(event.clientX, event.clientY);
  if (index === ui.hover) return;
  ui.hover = index;
  requestDraw();
});
canvas.addEventListener("click", (event) => {
  pressing = false;
  ui.selected = provinceAt(event.clientX, event.clientY);
  render();
});

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  requestDraw();
}
const k = Math.min(canvas.clientWidth / map.width, canvas.clientHeight / map.height);
const zoomBehavior = zoom<HTMLCanvasElement, unknown>().scaleExtent([k * 0.9, 14]).on("zoom", (event) => {
  transform = event.transform;
  requestDraw();
});
select(canvas).call(zoomBehavior).on("dblclick.zoom", null).call(
  zoomBehavior.transform,
  zoomIdentity.translate((canvas.clientWidth - map.width * k) / 2, (canvas.clientHeight - map.height * k) / 2).scale(k),
);
window.addEventListener("resize", resize);
resize();
render();
