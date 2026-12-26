import { el, svg } from "./dom.js";
import { axisTicks, kr, longDate, shortDate, unbroken } from "./format.js";
import { t } from "./text.js";

const HEIGHT = 280;
const TOP = 16;
const BOTTOM = 28;
const RIGHT = 12;

export function priceChart(days, whereText, width) {
  const prices = days.map((day) => day.lowest_ore);
  const ticks = axisTicks(Math.min(...prices), Math.max(...prices));
  const left = Math.max(...ticks.map((tick) => kr(tick).length)) * 7.5 + 10;
  const start = Date.parse(days[0].date);
  const length = Date.parse(days.at(-1).date) - start || 1;
  const x = (day) => left + ((Date.parse(day) - start) / length) * (width - left - RIGHT);
  const y = (ore) => HEIGHT - BOTTOM - ((ore - ticks[0]) / (ticks.at(-1) - ticks[0])) * (HEIGHT - TOP - BOTTOM);

  // A price holds until the next one, so the line moves in steps.
  const path = unbroken(days)
    .map((run) =>
      run
        .map((day, i) => (i ? `H${x(day.date).toFixed(1)}V${y(day.lowest_ore).toFixed(1)}` : `M${x(day.date).toFixed(1)} ${y(day.lowest_ore).toFixed(1)}h0`))
        .join(""),
    )
    .join("");

  const labels = days.length > 2 ? [days[0], days[Math.floor(days.length / 2)], days.at(-1)] : days;
  const cursor = svg("line", { class: "cursor", y1: TOP, y2: HEIGHT - BOTTOM, visibility: "hidden" });
  const dot = svg("circle", { class: "dot", r: 5 });
  const tip = el("div", { class: "tip", hidden: "" });
  let selected = days.length - 1;

  const place = (index) => {
    selected = index;
    const day = days[index];
    dot.setAttribute("cx", x(day.date));
    dot.setAttribute("cy", y(day.lowest_ore));
  };
  const show = (index) => {
    place(index);
    const day = days[index];
    cursor.setAttribute("x1", x(day.date));
    cursor.setAttribute("x2", x(day.date));
    cursor.setAttribute("visibility", "visible");
    tip.replaceChildren(el("strong", {}, kr(day.lowest_ore)), longDate(day.date), el("br"), whereText(day));
    tip.hidden = false;
    const room = tip.parentElement.clientWidth - tip.offsetWidth;
    const beside = x(day.date) + 12;
    tip.style.left = `${Math.max(0, beside <= room ? beside : x(day.date) - 12 - tip.offsetWidth)}px`;
  };
  const hide = () => {
    cursor.setAttribute("visibility", "hidden");
    tip.hidden = true;
    place(days.length - 1);
  };
  const follow = (event) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const distances = days.map((day) => Math.abs(x(day.date) - at));
    show(distances.indexOf(Math.min(...distances)));
  };
  const keys = (event) => {
    const target = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: days.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    show(Math.min(days.length - 1, Math.max(0, target)));
  };

  place(selected);
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  const [from, to] = [longDate(days[0].date), longDate(days.at(-1).date)];
  const summary = t(
    `Lägsta pris från ${from} till ${to}. Som lägst ${kr(lowest)}, som högst ${kr(highest)}, senast ${kr(prices.at(-1))}. Använd piltangenterna för att se en dag i taget.`,
    `Lowest price from ${from} to ${to}. At its lowest ${kr(lowest)}, at its highest ${kr(highest)}, latest ${kr(prices.at(-1))}. Use the arrow keys to see one day at a time.`,
  );
  const drawing = svg(
    "svg",
    {
      viewBox: `0 0 ${width} ${HEIGHT}`, role: "img", "aria-label": summary, tabindex: 0,
      onpointermove: follow, onpointerdown: follow, onpointerleave: hide,
      onfocus: () => show(selected), onblur: hide, onkeydown: keys,
    },
    ticks.map((tick) => [
      svg("line", { class: "grid", x1: left, x2: width - RIGHT, y1: y(tick), y2: y(tick) }),
      svg("text", { x: left - 8, y: y(tick) + 4, "text-anchor": "end" }, kr(tick)),
    ]),
    labels.map((day, i) =>
      svg("text", { x: x(day.date), y: HEIGHT - 8, "text-anchor": i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle" }, shortDate(day.date)),
    ),
    cursor,
    svg("path", { class: "price-line", d: path }),
    dot,
  );
  return el("div", { class: "chart" }, drawing, tip);
}
