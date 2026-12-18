import { pagesOf } from "./domain.ts";

export const priceLayouts = [
  { id: "classic", name: "Klasik", width: 1080, height: 1350, description: "Daftar minimalis" },
  { id: "arena-single", name: "Arena 1 Kolom", width: 1024, height: 1536, description: "Nominal dan harga besar" },
  { id: "arena-grid", name: "Arena 2 Kolom", width: 1024, height: 1536, description: "Dua nominal per baris" },
  { id: "arena-sections", name: "Arena Kategori", width: 1024, height: 1536, description: "Panel padat per jenis nominal" },
  { id: "editorial", name: "Editorial", width: 1080, height: 1350, description: "Katalog krem bergaya cetak" },
  { id: "neon-grid", name: "Neon Grid", width: 1080, height: 1350, description: "Grid dua kolom per kategori" },
  { id: "story-blue", name: "Blue Story", width: 1080, height: 1920, description: "Poster biru 9:16 untuk Story" },
] as const;

export type PriceLayout = (typeof priceLayouts)[number]["id"];
export type ArenaLayout = keyof typeof arenaLayout;
export type CatalogLayout = keyof typeof catalogLayout;
type GroupedLayout = Exclude<PriceLayout, "classic">;
type Group = "points" | "silver" | "diamonds" | "nominal" | "passes";
export type PriceRow = { name: string; amount: number };
export type PriceSection = { group: Group; rows: PriceRow[] };

export const groupTitles: Record<Group, string> = {
  points: "FC Points", silver: "Silver", diamonds: "Diamonds", nominal: "Nominal", passes: "Pass & Bonus",
};

export const arenaLayout = {
  "arena-single": { columns: 1, rowHeight: 78, textSize: 45 },
  "arena-grid": { columns: 2, rowHeight: 76, textSize: 33 },
  "arena-sections": { columns: 1, rowHeight: 40, textSize: 33 },
} as const;

export const arenaTable = { top: 483, bottom: 1227, header: 52, padding: 16, gap: 14 } as const;
export const catalogLayout = {
  editorial: { columns: 1, top: 375, bottom: 1213, header: 49, padding: 0, gap: 20, rowHeight: 48 },
  "neon-grid": { columns: 2, top: 330, bottom: 1213, header: 50, padding: 0, gap: 20, rowHeight: 94 },
  "story-blue": { columns: 1, top: 652, bottom: 1713, header: 53, padding: 0, gap: 23, rowHeight: 62 },
} as const;

const groupOrder = Object.keys(groupTitles) as Group[];
const catalogGroupOrder: Group[] = ["passes", "points", "silver", "diamonds", "nominal"];

export function gameArt(slug: string) {
  if (["mobile-legends", "mobile-legends-bang-bang", "mlbb"].includes(slug)) return "mobile-legends";
  if (["magic-chess-go-go", "magic-chess", "mcgg"].includes(slug)) return "magic-chess-go-go";
  if (["fc-mobile", "ea-sports-fc-mobile"].includes(slug)) return "fc-mobile";
  return null;
}

export function defaultPriceLayout(slug: string): PriceLayout {
  const art = gameArt(slug);
  if (art === "mobile-legends") return "arena-single";
  if (art === "magic-chess-go-go") return "arena-grid";
  if (art === "fc-mobile") return "arena-sections";
  return "classic";
}

export function priceLayoutInfo(layout: PriceLayout) {
  return priceLayouts.find((item) => item.id === layout)!;
}

function groupFor(name: string): Group {
  if (/\b(?:pass|wdp|membership|weekly\s+card|monthly\s+card|first\s+(?:recharge|(?:top\s*[- ]?\s*up)|only))\b/i.test(name)) return "passes";
  if (/\bfc\s*points?\b/i.test(name)) return "points";
  if (/\bsilver\b/i.test(name)) return "silver";
  if (/\bdiamonds?\b/i.test(name) || /^\s*[\d.,]+\s*d\s*$/i.test(name)) return "diamonds";
  return "nominal";
}

export function isArenaLayout(layout: PriceLayout): layout is ArenaLayout {
  return Object.hasOwn(arenaLayout, layout);
}

export function priceTable(layout: GroupedLayout) {
  return isArenaLayout(layout) ? { ...arenaTable, ...arenaLayout[layout] } : catalogLayout[layout];
}

export function priceSectionHeight(layout: GroupedLayout, count: number) {
  const { columns, rowHeight, header, padding } = priceTable(layout);
  return header + padding + Math.ceil(count / columns) * rowHeight;
}

export function buildPricePages(rows: PriceRow[], layout: PriceLayout): PriceSection[][] {
  if (layout === "classic") return pagesOf(rows, 14).map((items) => [{ group: "nominal", rows: items }]);
  const grouped = new Map<Group, PriceRow[]>();
  for (const row of rows) {
    const group = groupFor(row.name);
    const items = grouped.get(group);
    if (items) items.push(row);
    else grouped.set(group, [row]);
  }

  const table = priceTable(layout);
  const { columns, rowHeight } = table;
  const budget = table.bottom - table.top;
  const overhead = table.header + table.padding;
  const pages: PriceSection[][] = [];
  let sections: PriceSection[] = [];
  let used = 0;

  for (const group of isArenaLayout(layout) ? groupOrder : catalogGroupOrder) {
    const items = grouped.get(group) ?? [];
    for (let offset = 0; offset < items.length;) {
      const gap = sections.length ? table.gap : 0;
      const capacity = Math.floor((budget - used - gap - overhead) / rowHeight) * columns;
      if (capacity <= 0) {
        pages.push(sections);
        sections = [];
        used = 0;
        continue;
      }
      const part = items.slice(offset, offset + capacity);
      sections.push({ group, rows: part });
      used += gap + priceSectionHeight(layout, part.length);
      offset += part.length;
    }
  }
  if (sections.length) pages.push(sections);
  return pages;
}
