import { roomSlideLinesFilled } from "./roomSlideLines.ts";
import { roomSlidePlayFilled } from "./roomSlidePlay.ts";
import { roomSlidePollKit, roomSlidePollOf } from "./roomSlidePoll.ts";
import { roomSlideTableKit } from "./roomSlideTable.ts";
import { roomSlideVideoOf, roomSlideVideoStill } from "./roomSlideVideo.ts";

// The parts of a page's element read and written here, named because hosts with no DOM load this file too.
interface ChartEl {
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}
interface ChartBox extends ChartEl {
  setAttribute(name: string, value: string): void;
  innerHTML: string;
  readonly offsetWidth: number;
  readonly offsetHeight: number;
}

export type RoomChartType = "bar" | "hbar" | "line" | "pie" | "donut";

export interface RoomChartSeries {
  readonly name: string;
  /** One per label; null where there is no value. */
  readonly values: ReadonlyArray<number | null>;
}

/** A slide chart's data and look, as its `data-tj-chart` attribute holds it in JSON. */
export interface RoomChart {
  readonly type: RoomChartType;
  readonly title: string;
  readonly labels: ReadonlyArray<string>;
  readonly series: ReadonlyArray<RoomChartSeries>;
  readonly legend: boolean;
  readonly values: boolean;
  /** A description for screen readers; the title stands in without one. */
  readonly alt?: string;
}

/**
 * Everything about slide charts: reading and checking their data, and drawing them as inline SVG
 * in theme colours, sized to their element. Stringified into the slide editor's frame, so it uses
 * nothing outside itself; `read` and `write` need a DOM, the rest are plain functions.
 */
export function roomSlideChartKit() {
  const LABELS_MAX = 40;
  const SERIES_MAX = 8;
  const TEXT_MAX = 80;
  const ALT_MAX = 500;
  const TYPES: ReadonlyArray<RoomChartType> = ["bar", "hbar", "line", "pie", "donut"];
  const WIDTH = 960;
  const HEIGHT = 600;
  /** Hue turns from the theme's accent: far apart first, so few series stay easy to tell apart. */
  const TURNS = [0, 150, 250, 60, 200, 300, 100, 30];

  const color = (index: number) => {
    const turn = TURNS[index % TURNS.length] ?? 0;
    if (turn === 0) return "var(--tj-accent)";
    const mix = 25 + ((index * 23) % 50);
    return `color-mix(in oklab,var(--tj-accent) ${100 - mix}%,var(--tj-ink));fill:oklch(from var(--tj-accent) l c calc(h + ${turn}))`;
  };
  const stroke = (index: number) => color(index).replace(/fill:/g, "stroke:");

  const text = (value: unknown) =>
    typeof value === "string"
      ? value
          .replace(/[\p{Cc}]+/gu, " ")
          .trim()
          .slice(0, TEXT_MAX)
      : typeof value === "number" && Number.isFinite(value)
        ? String(value)
        : "";
  /** A number from what someone typed or pasted: `1,200`, `$4.5`, `12%`; null when there is none. */
  const number = (value: unknown): number | null => {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string") return null;
    const clean = value.replace(/[\s,$€£¥%]/g, "").replace(/^\((.*)\)$/, "-$1");
    if (clean === "" || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(clean)) return null;
    const parsed = Number(clean);
    return Number.isFinite(parsed) ? parsed : null;
  };

  /** A chart from untrusted data, every field checked and capped; null when it is not one. */
  const parse = (value: unknown): RoomChart | null => {
    if (typeof value !== "object" || value === null) return null;
    const said: Readonly<Record<string, unknown>> = { ...value };
    const type = TYPES.find((one) => one === said.type);
    if (type === undefined) return null;
    const labels = Array.isArray(said.labels) ? said.labels.slice(0, LABELS_MAX).map(text) : [];
    const series = (Array.isArray(said.series) ? said.series : [])
      .slice(0, SERIES_MAX)
      .flatMap((one: unknown) => {
        if (typeof one !== "object" || one === null) return [];
        const s: Readonly<Record<string, unknown>> = { ...one };
        const values = Array.isArray(s.values) ? s.values : [];
        return [
          {
            name: text(s.name),
            values: labels.map((_, at) => number(values[at])),
          },
        ];
      });
    const alt =
      typeof said.alt === "string"
        ? said.alt
            .replace(/[\p{Cc}]+/gu, " ")
            .trim()
            .slice(0, ALT_MAX)
        : "";
    return {
      type,
      title: text(said.title),
      labels,
      series,
      legend: said.legend !== false,
      values: said.values === true,
      ...(alt === "" ? {} : { alt }),
    };
  };

  const blank = (type: RoomChartType): RoomChart =>
    type === "pie" || type === "donut"
      ? {
          type,
          title: "",
          labels: ["North", "South", "East", "West"],
          series: [{ name: "Share", values: [38, 27, 21, 14] }],
          legend: true,
          values: true,
        }
      : {
          type,
          title: "",
          labels: ["Q1", "Q2", "Q3", "Q4"],
          series: [
            { name: "This year", values: [12, 19, 15, 24] },
            { name: "Last year", values: [9, 14, 13, 17] },
          ],
          legend: true,
          values: false,
        };

  /** The data as it is stored: compact JSON, nothing left out that `parse` reads. */
  const attr = (chart: RoomChart) => JSON.stringify(chart);

  const escape = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const r = (value: number) => Math.round(value * 10) / 10;
  const wide = (value: string, size: number) => value.length * size * 0.56;
  const cut = (value: string, room: number, size: number) => {
    if (wide(value, size) <= room) return value;
    const keep = Math.max(1, Math.floor(room / (size * 0.56)) - 1);
    return value.slice(0, keep).trimEnd() + "…";
  };

  /** Round steps for an axis from `low` to `high`: about `count` of them, and the step. */
  const ticks = (low: number, high: number, count = 5) => {
    const lo = Math.min(low, high);
    const hi = Math.max(low, high);
    const span = hi - lo || Math.abs(hi) || 1;
    const raw = span / Math.max(1, count);
    const power = 10 ** Math.floor(Math.log10(raw));
    const scaled = raw / power;
    const step =
      (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10) * power;
    const start = Math.floor(lo / step + 1e-9) * step;
    const end = Math.ceil(hi / step - 1e-9) * step;
    const list: Array<number> = [];
    for (let at = start; at <= end + step / 2 && list.length < 40; at += step) {
      list.push(Number((Math.round(at / step) * step).toPrecision(12)));
    }
    if (list.length < 2) list.push((list[0] ?? 0) + step);
    return { list, step };
  };
  /** A value as an axis or label shows it: short, with k, M or B for large ones. */
  const format = (value: number, step = 0) => {
    const size = Math.max(Math.abs(value), Math.abs(step));
    const [unit, by] =
      size >= 1e9 ? ["B", 1e9] : size >= 1e6 ? ["M", 1e6] : size >= 1e4 ? ["k", 1e3] : ["", 1];
    const shown = value / by;
    const places =
      step === 0
        ? Math.abs(shown) >= 100 || Number.isInteger(shown)
          ? 0
          : Math.abs(shown) >= 10
            ? 1
            : 2
        : Math.max(0, Math.min(3, -Math.floor(Math.log10(step / by) + 1e-9)));
    const out = Number(shown.toFixed(places)).toLocaleString("en-US", {
      maximumFractionDigits: places,
    });
    return out + unit;
  };

  const svg = (chart: RoomChart, width: number, height: number) => {
    const W = Math.max(80, Math.round(width));
    const H = Math.max(60, Math.round(height));
    const size = Math.round(Math.min(32, Math.max(16, Math.min(W, H) / 22)));
    const titleSize = Math.round(size * 1.35);
    const pad = Math.round(size * 0.6);
    const pie = chart.type === "pie" || chart.type === "donut";
    const parts: Array<string> = [];
    let top = 0;
    if (chart.title !== "") {
      parts.push(
        `<text x="0" y="${titleSize}" style="fill:var(--tj-ink);font:var(--tj-heading-weight,600) ${titleSize}px var(--tj-heading)">${escape(cut(chart.title, W, titleSize))}</text>`,
      );
      top += Math.round(titleSize * 1.6);
    }
    const keys = pie
      ? chart.labels.map((name, index) => ({ name, index }))
      : chart.series.map((one, index) => ({ name: one.name, index }));
    if (chart.legend && keys.length > 0) {
      const swatch = Math.round(size * 0.7);
      let x = 0;
      let y = top;
      const items: Array<string> = [];
      for (const key of keys) {
        const label = cut(key.name || `Series ${key.index + 1}`, W / 2, size);
        const room = swatch + 8 + wide(label, size) + size * 1.2;
        if (x > 0 && x + room > W) {
          x = 0;
          y += Math.round(size * 1.5);
        }
        items.push(
          `<rect x="${r(x)}" y="${r(y + (size * 1.3 - swatch) / 2)}" width="${swatch}" height="${swatch}" style="fill:${color(key.index)}"/><text x="${r(x + swatch + 8)}" y="${r(y + size)}">${escape(label)}</text>`,
        );
        x += room;
      }
      parts.push(`<g style="fill:var(--tj-muted)">${items.join("")}</g>`);
      top = y + Math.round(size * 2);
    }
    const all = chart.series.flatMap((one) => one.values).filter((v): v is number => v !== null);
    if (pie) {
      const values = (chart.series[0]?.values ?? []).map((v) => Math.max(0, v ?? 0));
      const total = values.reduce((sum, v) => sum + v, 0);
      const room = chart.values ? size * 2.6 : pad;
      const radius = Math.max(10, Math.min(W / 2 - room, (H - top) / 2 - room));
      const cx = W / 2;
      const cy = top + (H - top) / 2;
      const hole = chart.type === "donut" ? radius * 0.58 : 0;
      const at = (angle: number, dist: number) =>
        `${r(cx + Math.cos(angle) * dist)} ${r(cy + Math.sin(angle) * dist)}`;
      if (total <= 0) {
        parts.push(
          `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r((radius + hole) / 2)}" style="fill:none;stroke:var(--tj-line);stroke-width:${r(radius - hole || radius)}px"/>`,
        );
      }
      let angle = -Math.PI / 2;
      const slices: Array<string> = [];
      const labels: Array<string> = [];
      values.forEach((value, index) => {
        if (value <= 0 || total <= 0) return;
        const turn = (value / total) * Math.PI * 2;
        const end = angle + turn;
        const large = turn > Math.PI ? 1 : 0;
        const d =
          turn >= Math.PI * 2 - 1e-6
            ? hole > 0
              ? `M${at(0, radius)}A${r(radius)} ${r(radius)} 0 1 1 ${at(Math.PI, radius)}A${r(radius)} ${r(radius)} 0 1 1 ${at(0, radius)}M${at(0, hole)}A${r(hole)} ${r(hole)} 0 1 0 ${at(Math.PI, hole)}A${r(hole)} ${r(hole)} 0 1 0 ${at(0, hole)}Z`
              : `M${at(0, radius)}A${r(radius)} ${r(radius)} 0 1 1 ${at(Math.PI, radius)}A${r(radius)} ${r(radius)} 0 1 1 ${at(0, radius)}Z`
            : hole > 0
              ? `M${at(angle, radius)}A${r(radius)} ${r(radius)} 0 ${large} 1 ${at(end, radius)}L${at(end, hole)}A${r(hole)} ${r(hole)} 0 ${large} 0 ${at(angle, hole)}Z`
              : `M${r(cx)} ${r(cy)}L${at(angle, radius)}A${r(radius)} ${r(radius)} 0 ${large} 1 ${at(end, radius)}Z`;
        slices.push(`<path d="${d}" style="fill:${color(index)}"/>`);
        if (chart.values) {
          const middle = angle + turn / 2;
          const x = cx + Math.cos(middle) * (radius + size * 1.4);
          const y = cy + Math.sin(middle) * (radius + size * 1.4) + size * 0.35;
          labels.push(`<text x="${r(x)}" y="${r(y)}">${Math.round((value / total) * 100)}%</text>`);
        }
        angle = end;
      });
      if (slices.length > 0) {
        parts.push(
          `<g style="stroke:var(--tj-bg,#fff);stroke-width:3px;stroke-linejoin:round">${slices.join("")}</g>`,
        );
      }
      if (labels.length > 0) {
        parts.push(`<g style="fill:var(--tj-ink)" text-anchor="middle">${labels.join("")}</g>`);
      }
    } else {
      const flat = chart.type === "hbar";
      const line = chart.type === "line";
      const low = all.length === 0 ? 0 : Math.min(...all);
      const high = all.length === 0 ? 1 : Math.max(...all);
      const zero = !line || (low >= 0 && low < high / 2) || (high <= 0 && high > low / 2);
      const axis = ticks(zero ? Math.min(0, low) : low, zero ? Math.max(0, high) : high);
      const first = axis.list[0] ?? 0;
      const last = axis.list[axis.list.length - 1] ?? 1;
      const count = Math.max(1, chart.labels.length);
      const tickWidth = Math.max(...axis.list.map((v) => wide(format(v, axis.step), size)));
      const labelWidth = flat
        ? Math.min(W * 0.35, Math.max(0, ...chart.labels.map((label) => wide(label, size))))
        : 0;
      const valueRoom = chart.values ? size * 1.3 : 0;
      const left = flat ? labelWidth + pad : tickWidth + pad;
      const right = W - (flat ? Math.max(valueRoom * 2.5, tickWidth / 2) : pad);
      const bottom = H - (flat ? size * 1.6 : size * 1.8);
      const plotTop = top + (flat ? 0 : valueRoom);
      const span = last - first || 1;
      const grid: Array<string> = [];
      const tickText: Array<string> = [];
      for (const value of axis.list) {
        const label = format(value, axis.step);
        if (flat) {
          const x = left + ((value - first) / span) * (right - left);
          grid.push(`M${r(x)} ${r(plotTop)}V${r(bottom)}`);
          tickText.push(`<text x="${r(x)}" y="${r(bottom + size * 1.3)}">${label}</text>`);
        } else {
          const y = bottom - ((value - first) / span) * (bottom - plotTop);
          grid.push(`M${r(left)} ${r(y)}H${r(right)}`);
          tickText.push(`<text x="${r(left - pad)}" y="${r(y + size * 0.35)}">${label}</text>`);
        }
      }
      parts.push(
        `<path d="${grid.join("")}" style="fill:none;stroke:var(--tj-line);stroke-width:2px"/>`,
        `<g style="fill:var(--tj-muted)" text-anchor="${flat ? "middle" : "end"}">${tickText.join("")}</g>`,
      );
      const band = (flat ? bottom - plotTop : right - left) / count;
      const place = (value: number) =>
        flat
          ? left + ((value - first) / span) * (right - left)
          : bottom - ((value - first) / span) * (bottom - plotTop);
      const base = place(Math.min(last, Math.max(first, 0)));
      const names: Array<string> = [];
      chart.labels.forEach((label, index) => {
        const middle = (flat ? plotTop : left) + band * (index + 0.5);
        names.push(
          flat
            ? `<text x="${r(left - pad)}" y="${r(middle + size * 0.35)}">${escape(cut(label, labelWidth, size))}</text>`
            : `<text x="${r(middle)}" y="${r(bottom + size * 1.35)}">${escape(cut(label, band - 4, size))}</text>`,
        );
      });
      parts.push(
        `<g style="fill:var(--tj-muted)" text-anchor="${flat ? "end" : "middle"}">${names.join("")}</g>`,
      );
      const valueText: Array<string> = [];
      const many = Math.max(1, chart.series.length);
      chart.series.forEach((one, s) => {
        const marks: Array<string> = [];
        if (line) {
          let path = "";
          let open = false;
          one.values.forEach((value, index) => {
            if (value === null) {
              open = false;
              return;
            }
            const x = left + band * (index + 0.5);
            const y = place(value);
            path += `${open ? "L" : "M"}${r(x)} ${r(y)}`;
            open = true;
            marks.push(`<circle cx="${r(x)}" cy="${r(y)}" r="${r(size * 0.28)}"/>`);
            if (chart.values) {
              valueText.push(`<text x="${r(x)}" y="${r(y - size * 0.6)}">${format(value)}</text>`);
            }
          });
          parts.push(
            `<path d="${path}" style="fill:none;stroke:${stroke(s)};stroke-width:${r(size * 0.2)}px;stroke-linejoin:round;stroke-linecap:round"/>`,
            `<g style="fill:${color(s)}">${marks.join("")}</g>`,
          );
          return;
        }
        const group = band * 0.72;
        const thick = group / many;
        one.values.forEach((value, index) => {
          if (value === null) return;
          const start = (flat ? plotTop : left) + band * index + (band - group) / 2 + thick * s;
          const end = place(value);
          const lo = Math.min(base, end);
          const extent = Math.max(1, Math.abs(end - base));
          const gap = Math.min(4, thick * 0.12);
          marks.push(
            flat
              ? `<rect x="${r(lo)}" y="${r(start + gap / 2)}" width="${r(extent)}" height="${r(thick - gap)}"/>`
              : `<rect x="${r(start + gap / 2)}" y="${r(lo)}" width="${r(thick - gap)}" height="${r(extent)}"/>`,
          );
          if (chart.values) {
            const label = format(value);
            valueText.push(
              flat
                ? `<text x="${r(value < 0 ? end - 8 : end + 8)}" y="${r(start + thick / 2 + size * 0.35)}" text-anchor="${value < 0 ? "end" : "start"}">${label}</text>`
                : `<text x="${r(start + thick / 2)}" y="${r(value < 0 ? end + size * 1.1 : end - size * 0.4)}">${label}</text>`,
            );
          }
        });
        parts.push(`<g style="fill:${color(s)}">${marks.join("")}</g>`);
      });
      parts.push(
        `<path d="${flat ? `M${r(base)} ${r(plotTop)}V${r(bottom)}` : `M${r(left)} ${r(base)}H${r(right)}`}" style="stroke:var(--tj-muted);stroke-width:2px"/>`,
      );
      if (valueText.length > 0) {
        parts.push(`<g style="fill:var(--tj-ink)" text-anchor="middle">${valueText.join("")}</g>`);
      }
    }
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="${escape(chart.alt || chart.title || "Chart")}" style="display:block;overflow:visible;font:400 ${size}px var(--tj-body)">${parts.join("")}</svg>`;
  };

  /** A new chart for a slide; the editor places it. */
  const html = (chart: RoomChart) => {
    const pie = chart.type === "pie" || chart.type === "donut";
    const width = pie ? 720 : WIDTH;
    return `<div data-tj-name="Chart" data-tj-chart="${escape(attr(chart))}" style="position:absolute;left:0px;top:0px;width:${width}px;height:${HEIGHT}px;margin:0">${svg(chart, width, HEIGHT)}</div>`;
  };

  const fromText = (value: string | null): RoomChart | null => {
    if (value === null) return null;
    try {
      return parse(JSON.parse(value));
    } catch {
      return null;
    }
  };
  const is = (el: ChartEl) => el.hasAttribute("data-tj-chart");
  /** A chart element's data; a DOM is needed. */
  const read = (el: ChartEl): RoomChart =>
    fromText(el.getAttribute("data-tj-chart")) ?? blank("bar");
  /** Puts a chart's data on its element and draws it for the element's size. */
  const write = (el: ChartBox, chart: RoomChart) => {
    el.setAttribute("data-tj-chart", attr(chart));
    el.innerHTML = svg(chart, el.offsetWidth || WIDTH, el.offsetHeight || HEIGHT);
  };

  return {
    LABELS_MAX,
    SERIES_MAX,
    color,
    number,
    parse,
    fromText,
    blank,
    attr,
    ticks,
    format,
    svg,
    html,
    is,
    read,
    write,
  };
}

export type RoomSlideChartKit = ReturnType<typeof roomSlideChartKit>;

const ENTITIES: Readonly<Record<string, string>> = {
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
};
const CHART_EMPTY =
  /<(div|figure)\b([^>]*?\sdata-tj-chart\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*)>\s*<\/\1\s*>/gi;
const VIDEO_EMPTY =
  /<div\b([^>]*?\sdata-tj-video\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*)>\s*<\/div\s*>/gi;
const POLL_EMPTY =
  /<div\b([^>]*?\sdata-tj-poll\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*)>\s*<\/div\s*>/gi;
const TABLE_OPEN =
  /<table\b[^>]*\bclass\s*=\s*(?:"[^"]*\btj-tb\b[^"]*"|'[^']*\btj-tb\b[^']*')[^>]*>(?!\s*<style)/gi;

/**
 * A slide page as an agent wrote it, with what the editor would draw put in: each empty chart
 * and poll element drawn from its data, each `tj-tb` table given its style block, each empty
 * video element its still, and each empty interactive piece its inside.
 */
export function roomSlideBlocksFilled(page: string): string {
  const charts = roomSlideChartKit();
  const tables = roomSlideTableKit();
  const polls = roomSlidePollKit();
  const decoded = (value: string) =>
    value.replace(/&(?:quot|#34|#39|apos|lt|gt|amp);/g, (one) => ENTITIES[one] ?? one);
  const filled = page
    .replace(CHART_EMPTY, (whole, tag: string, attrs: string, double?: string, single?: string) => {
      const raw = decoded(double ?? single ?? "");
      const chart = charts.fromText(raw);
      if (chart === null) return whole;
      const size = (name: string) => {
        const found = new RegExp(`[;"'\\s]${name}\\s*:\\s*(\\d+(?:\\.\\d+)?)px`, "i").exec(attrs);
        return found === null ? null : Number(found[1]);
      };
      return `<${tag}${attrs}>${charts.svg(chart, size("width") ?? 960, size("height") ?? 600)}</${tag}>`;
    })
    .replace(POLL_EMPTY, (whole, attrs: string, double?: string, single?: string) => {
      let said: unknown = null;
      try {
        said = JSON.parse(decoded(double ?? single ?? ""));
      } catch {
        return whole;
      }
      const poll = roomSlidePollOf(said);
      return poll === null ? whole : `<div${attrs}>${polls.markup(poll)}</div>`;
    })
    .replace(TABLE_OPEN, (open) => `${open}<style>${tables.css}</style>`)
    .replace(VIDEO_EMPTY, (whole, attrs: string, double?: string, single?: string) => {
      const video = roomSlideVideoOf(double ?? single ?? null);
      return video === null ? whole : `<div${attrs}>${roomSlideVideoStill(video)}</div>`;
    });
  return roomSlideLinesFilled(roomSlidePlayFilled(filled));
}
