import { pagesOf } from "./domain.ts";

export const priceLayouts = [
  { id: "classic", name: "Klasik", width: 1080, height: 1350, description: "Daftar minimalis" },
  { id: "arena-single", name: "Arena 1 Kolom", width: 1024, height: 1536, description: "Nominal dan harga besar" },
  { id: "arena-grid", name: "Arena 2 Kolom", width: 1024, height: 1536, description: "Dua nominal per baris" },
  { id: "arena-sections", name: "Arena Kategori", width: 1024, height: 1536, description: "Panel padat per jenis nominal" },
] as const;

export type PriceLayout = (typeof priceLayouts)[number]["id"];
export type ArenaLayout = Exclude<PriceLayout, "classic">;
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
const groupOrder = Object.keys(groupTitles) as Group[];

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

export function arenaSectionHeight(layout: ArenaLayout, count: number) {
  const { columns, rowHeight } = arenaLayout[layout];
  return arenaTable.header + arenaTable.padding + Math.ceil(count / columns) * rowHeight;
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

  const budget = arenaTable.bottom - arenaTable.top;
  const { columns, rowHeight } = arenaLayout[layout];
  const overhead = arenaTable.header + arenaTable.padding;
  const pages: PriceSection[][] = [];
  let sections: PriceSection[] = [];
  let used = 0;

  for (const group of groupOrder) {
    const items = grouped.get(group) ?? [];
    for (let offset = 0; offset < items.length;) {
      const gap = sections.length ? arenaTable.gap : 0;
      const capacity = Math.floor((budget - used - gap - overhead) / rowHeight) * columns;
      if (capacity <= 0) {
        pages.push(sections);
        sections = [];
        used = 0;
        continue;
      }
      const part = items.slice(offset, offset + capacity);
      sections.push({ group, rows: part });
      used += gap + arenaSectionHeight(layout, part.length);
      offset += part.length;
    }
  }
  if (sections.length) pages.push(sections);
  return pages;
}
