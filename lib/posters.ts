import { formatRp, formatWib, getReceiptData } from "./domain";
import {
  arenaLayout, arenaTable, catalogLayout, gameArt, groupTitles, isArenaLayout, priceLayoutInfo, priceSectionHeight,
  type ArenaLayout, type CatalogLayout, type PriceLayout, type PriceSection,
} from "./price-layouts";

export type PricePage = {
  kind: "prices"; game: string; slug: string; hasZone: boolean; layout: PriceLayout;
  sections: PriceSection[]; generatedAt: string; page: number; total: number;
};
export type ReceiptPage = { kind: "receipt"; receipt: ReturnType<typeof getReceiptData> };
export type PosterPage = PricePage | ReceiptPage;

const ink = "#f6f2e9";
const faded = "#b2afa8";
const gold = "#ffcf54";
const artwork = new Map<string, Promise<HTMLImageElement>>();

function loadImage(path: string) {
  const cached = artwork.get(path);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      artwork.delete(path);
      reject(new Error("Aset desain PapaStore gagal dimuat."));
    };
    image.src = path;
  });
  artwork.set(path, pending);
  return pending;
}

export function posterDimensions(page: PosterPage) {
  if (page.kind === "prices") return priceLayoutInfo(page.layout);
  const { retailTotal, partial } = page.receipt;
  return { width: 1117, height: retailTotal !== null ? 1409 : partial ? 1120 : 1060 };
}

function text(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, opts: {
  size?: number; width?: number; weight?: number; color?: string | CanvasGradient; align?: CanvasTextAlign;
  italic?: boolean; family?: string;
} = {}) {
  const size = opts.size ?? 34;
  const font = (size: number) => (opts.italic ? "italic " : "") + (opts.weight ?? 700) +
    " " + size + "px " + (opts.family ?? "Arial") + ", sans-serif";
  ctx.font = font(size);
  const width = opts.width ?? 900;
  const measured = ctx.measureText(label).width;
  if (measured > width) ctx.font = font(Math.max(17, Math.floor(size * width / measured)));
  ctx.textAlign = opts.align ?? "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = opts.color ?? ink;
  ctx.fillText(label, x, y, width);
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, radius = 18) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  ctx.fillStyle = "#ffffff1f";
  ctx.fillRect(x, y, width, 2);
}

function background(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = "#0d0e11";
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width * 0.8, 0, 12, width * 0.8, 0, 700);
  glow.addColorStop(0, "#442b0e");
  glow.addColorStop(1, "#0d0e1100");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width - 120, 100);
  ctx.rotate(Math.PI / 4);
  for (let index = 0; index < 3; index += 1) {
    ctx.fillStyle = ["#ffcc4b52", "#ffcc4b2d", "#ffcc4b16"][index];
    ctx.fillRect(index * 28, -280, 10, 495);
  }
  ctx.restore();
  ctx.strokeStyle = "#ffffff30";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, width - 56, height - 56);
}

function drawPrices(ctx: CanvasRenderingContext2D, page: PricePage, crest: HTMLImageElement) {
  background(ctx, 1080, 1350);
  ctx.drawImage(crest, 70, 65, 155, 121);
  text(ctx, "DAFTAR HARGA", 72, 242, { color: gold, size: 30 });
  text(ctx, page.game, 70, 310, { size: 62, width: 940, weight: 800 });
  line(ctx, 72, 348, 936);
  text(ctx, "NOMINAL", 92, 399, { size: 22, color: faded });
  text(ctx, "HARGA JUAL", 987, 399, { size: 22, color: faded, align: "right" });

  for (const [index, row] of page.sections.flatMap((section) => section.rows).entries()) {
    const y = 422 + index * 54;
    box(ctx, 72, y, 936, 47, index % 2 ? "#14151a" : "#1b1c22", 9);
    text(ctx, row.name, 92, y + 32, { size: 28, width: 600 });
    text(ctx, formatRp(row.amount), 986, y + 32, { size: 28, width: 260, color: gold, align: "right" });
  }

  line(ctx, 72, 1223, 936);
  text(ctx, "PAPASTORE", 72, 1284, { size: 25, color: gold });
  if (page.total > 1) text(ctx, page.page + " / " + page.total, 1008, 1284, { size: 24, color: faded, align: "right" });
}

function verticalGradient(ctx: CanvasRenderingContext2D, y: number, height: number, colors: string[]) {
  const gradient = ctx.createLinearGradient(0, y, 0, y + height);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  return gradient;
}

function shape(ctx: CanvasRenderingContext2D, points: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
}

function arenaRibbon(ctx: CanvasRenderingContext2D, label: string, y: number, width: number, size: number) {
  const left = (1024 - width) / 2;
  const right = left + width;
  const height = 48;
  ctx.save();
  shape(ctx, [[left, y + 24], [left + 24, y], [right - 24, y], [right, y + 24], [right - 24, y + height], [left + 24, y + height]]);
  ctx.lineWidth = 3;
  ctx.shadowColor = "#ff931b";
  ctx.shadowBlur = 14;
  ctx.strokeStyle = "#ffb841";
  ctx.fillStyle = verticalGradient(ctx, y, height, ["#7a130c", "#36100b", "#870f08"]);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, label, 512, y + 35, { size, align: "center", width: width - 67, color: "#fff0bf", italic: true });
}

function arenaIcon(ctx: CanvasRenderingContext2D, group: PriceSection["group"], x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.lineWidth = 1.5;
  if (group === "diamonds") {
    shape(ctx, [[0, 11], [6, 3], [26, 3], [32, 11], [16, 29]]);
    ctx.fillStyle = verticalGradient(ctx, 3, 26, ["#c7ffff", "#1998ef", "#08358d"]);
    ctx.strokeStyle = "#abfaff";
    ctx.fill();
    ctx.stroke();
    shape(ctx, [[0, 11], [32, 11], [16, 29], [9, 11], [13, 3], [20, 3], [24, 11], [16, 29]]);
    ctx.stroke();
  } else if (group === "points") {
    shape(ctx, [[1, 3], [31, 3], [16, 30]]);
    ctx.fillStyle = verticalGradient(ctx, 3, 27, ["#4bd950", "#0b5c22"]);
    ctx.strokeStyle = "#8fff84";
    ctx.fill();
    ctx.stroke();
    text(ctx, "FC", 16, 17, { size: 13, align: "center", italic: true });
  } else if (group === "silver") {
    ctx.beginPath();
    ctx.ellipse(16, 16, 15, 10, -0.27, 0, Math.PI * 2);
    ctx.fillStyle = verticalGradient(ctx, 5, 22, ["#e4f1ff", "#657181", "#aab6c2"]);
    ctx.strokeStyle = "#d2deeb";
    ctx.fill();
    ctx.stroke();
    text(ctx, "FC", 16, 20, { size: 11, align: "center", color: "#ffffed", italic: true });
  } else {
    box(ctx, 2, 7, 28, 18, "#835324", 4);
    ctx.strokeStyle = "#ffd460";
    ctx.strokeRect(3, 8, 26, 16);
    text(ctx, "✦", 16, 21, { size: 14, align: "center", color: "#ffe5a0" });
  }
  ctx.restore();
}

function drawArenaSection(ctx: CanvasRenderingContext2D, section: PriceSection, layout: ArenaLayout, y: number) {
  const { columns, rowHeight, textSize } = arenaLayout[layout];
  const height = priceSectionHeight(layout, section.rows.length);
  const x = 75;
  const width = 874;
  const panelY = y + 25;
  const columnWidth = (width - 25) / columns;
  const gutter = x + 12;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, panelY, width, height - 25, 25);
  ctx.shadowColor = "#ff7f13";
  ctx.shadowBlur = 18;
  ctx.fillStyle = verticalGradient(ctx, panelY, height - 25, ["#21170e", "#120d0a", "#1b0e08"]);
  ctx.strokeStyle = "#ffe398";
  ctx.lineWidth = 3;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  arenaRibbon(ctx, groupTitles[section.group].toUpperCase(), y, 440, 32);

  for (const [index, row] of section.rows.entries()) {
    const column = index % columns;
    const rowIndex = Math.floor(index / columns);
    const left = gutter + column * columnWidth;
    const top = y + arenaTable.header + rowHeight * rowIndex;
    const baseline = top + (rowHeight + textSize * 0.7) / 2;
    const iconSize = Math.min(37, rowHeight - 7);
    const priceWidth = columnWidth * (columns === 2 ? 0.38 : 0.35);
    const priceX = left + columnWidth - 16;
    const labelX = left + iconSize + (columns === 2 ? 17 : 27);
    ctx.fillStyle = rowIndex % 2 ? "#ffffff06" : "#e8a93b08";
    ctx.fillRect(left, top + 2, columnWidth - 1, rowHeight - 3);
    if (rowIndex > 0) {
      ctx.fillStyle = "#b8934c6b";
      ctx.fillRect(left + 7, top, columnWidth - 15, 1);
    }
    if (column === 1) {
      ctx.fillStyle = "#b8934c76";
      ctx.fillRect(left, top + 3, 1, rowHeight - 6);
    }
    arenaIcon(ctx, section.group, left + 9, top + (rowHeight - iconSize) / 2, iconSize);
    text(ctx, row.name, labelX, baseline, {
      width: Math.max(50, priceX - priceWidth - labelX - 12), size: textSize, italic: columns === 1,
    });
    text(ctx, formatRp(row.amount), priceX, baseline, {
      align: "right", width: priceWidth, size: textSize, italic: columns === 1, color: "#ffdc70",
    });
  }
  return height;
}

async function drawArena(ctx: CanvasRenderingContext2D, page: PricePage, layout: ArenaLayout) {
  const hero = gameArt(page.slug);
  const [frame, header, crest] = await Promise.all([
    loadImage("/price-art/frame.webp"), loadImage("/price-art/" + (hero ?? "mascot") + ".webp"),
    hero ? null : loadImage("/papastore-crest.webp"),
  ]);
  ctx.fillStyle = "#0c0806";
  ctx.fillRect(0, 0, 1024, 1536);
  ctx.drawImage(frame, 0, 430);
  ctx.drawImage(header, 0, 0);

  if (crest) {
    const fade = ctx.createLinearGradient(160, 0, 420, 0);
    fade.addColorStop(0, "#0c080600");
    fade.addColorStop(1, "#0c0806");
    ctx.fillStyle = fade;
    ctx.fillRect(160, 0, 864, 355);
    ctx.drawImage(crest, 565, 32, 196, 153);
    text(ctx, "DAFTAR HARGA", 657, 226, { size: 27, align: "center", color: gold, width: 620 });
    text(ctx, page.game.toUpperCase(), 657, 303, { size: 65, align: "center", width: 640, italic: true });
  }

  arenaRibbon(ctx, "TOP UP  •  " + (page.hasZone ? "UID + ZONE ID" : "VIA UID"), 414, 481, 27);
  const contentHeight = page.sections.reduce((height, section) => height + priceSectionHeight(layout, section.rows.length), 0) +
    (page.sections.length - 1) * arenaTable.gap;
  let y = arenaTable.top + Math.min(115, (arenaTable.bottom - arenaTable.top - contentHeight) / 2);
  for (const section of page.sections) {
    y += drawArenaSection(ctx, section, layout, y) + arenaTable.gap;
  }

  box(ctx, 251, 1372, 522, 36, "#ffd36b", 16);
  text(ctx, formatWib(page.generatedAt).toUpperCase(), 512, 1398, {
    size: 24, width: 475, align: "center", color: "#2c1609", italic: true,
  });
  if (page.total > 1) {
    box(ctx, 824, 1372, 95, 36, "#391a0c", 9);
    text(ctx, page.page + " / " + page.total, 872, 1397, { size: 20, width: 83, align: "center", color: "#ffe9bd" });
  }
}

function catalogFooter(ctx: CanvasRenderingContext2D, page: PricePage, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(64, y - 37, 952, 1);
  text(ctx, formatWib(page.generatedAt), 64, y, { size: 22, color, family: "Geist", weight: 500 });
  if (page.total > 1) {
    text(ctx, page.page + " / " + page.total, 1016, y, { size: 22, color, align: "right", family: "Geist" });
  }
}

function drawEditorial(ctx: CanvasRenderingContext2D, page: PricePage, crest: HTMLImageElement) {
  const { top, header, gap, rowHeight } = catalogLayout.editorial;
  const printInk = "#29251e";
  const copper = "#8d3c27";
  const rule = (y: number) => {
    ctx.fillStyle = "#c3af90";
    ctx.fillRect(64, y, 952, 2);
  };

  ctx.fillStyle = verticalGradient(ctx, 0, 1350, ["#f7efd9", "#f4e9d0", "#f9f4e7"]);
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = copper;
  ctx.fillRect(0, 0, 1080, 16);
  box(ctx, 64, 57, 94, 83, "#241d18", 10);
  ctx.drawImage(crest, 68, 64, 86, 67);
  text(ctx, "PAPASTORE", 176, 110, { family: "Geist", size: 30, color: printInk });
  text(ctx, "TOP UP GAME", 1016, 110, { family: "Geist", size: 22, color: copper, align: "right" });
  rule(163);
  text(ctx, "Daftar harga", 64, 287, { family: "Instrument Serif, Georgia", size: 132, weight: 400, color: printInk });
  text(ctx, page.game, 68, 344, { family: "Geist", size: 43, color: copper, width: 944, weight: 650 });

  let y = top;
  for (const section of page.sections) {
    box(ctx, 64, y, 952, header - 4, "#e9d9b9", 5);
    text(ctx, groupTitles[section.group], 84, y + 31, { family: "Geist", size: 25, color: copper });
    text(ctx, "Harga jual", 994, y + 31, { family: "Geist", size: 22, color: copper, align: "right" });
    y += header;
    for (const row of section.rows) {
      text(ctx, row.name, 84, y + 34, { family: "Geist", size: 32, weight: 530, color: printInk, width: 630 });
      text(ctx, formatRp(row.amount), 994, y + 34, { family: "Geist", size: 32, color: printInk, align: "right", width: 250 });
      y += rowHeight;
      rule(y - 2);
    }
    y += gap;
  }
  catalogFooter(ctx, page, 1281, "#6d5940");
}

function drawNeonGrid(ctx: CanvasRenderingContext2D, page: PricePage, crest: HTMLImageElement) {
  const { top, header, gap, rowHeight, columns } = catalogLayout["neon-grid"];
  const lime = "#d9ff74";
  const lilac = "#cabaff";
  ctx.fillStyle = verticalGradient(ctx, 0, 1350, ["#241650", "#130e2b", "#141334"]);
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.strokeStyle = "#c3abff16";
  ctx.lineWidth = 1;
  for (let x = 40; x < 1080; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1350);
    ctx.stroke();
  }
  box(ctx, 64, 55, 100, 82, "#120c22", 12);
  ctx.drawImage(crest, 71, 62, 86, 67);
  text(ctx, "PAPASTORE", 185, 110, { family: "Geist", size: 30, color: "#faf7ff" });

  shape(ctx, [[64, 165], [1016, 165], [1016, 306], [964, 350], [64, 350]]);
  ctx.fillStyle = "#bca9ff";
  ctx.fill();
  shape(ctx, [[891, 165], [1016, 165], [1016, 210], [975, 250], [835, 250]]);
  ctx.fillStyle = lime;
  ctx.fill();
  text(ctx, "DAFTAR HARGA", 96, 226, { family: "Geist", size: 29, color: "#30235e" });
  text(ctx, page.game, 93, 308, { family: "Geist", size: 76, color: "#120e2c", width: 870, weight: 800 });

  const cardWidth = 466;
  let y = top;
  for (const section of page.sections) {
    text(ctx, groupTitles[section.group].toUpperCase(), 64, y + 29, { family: "Geist", size: 25, color: lilac });
    y += header;
    for (const [index, row] of section.rows.entries()) {
      const x = 64 + (index % columns) * 486;
      const rowTop = y + Math.floor(index / columns) * rowHeight;
      const full = index % columns === 0 && index === section.rows.length - 1;
      const width = full ? 952 : cardWidth;
      box(ctx, x, rowTop, width, rowHeight - 8, "#7454ad", 15);
      box(ctx, x + 2, rowTop + 2, width - 4, rowHeight - 12, "#251b45", 13);
      if (full) {
        box(ctx, x + 22, rowTop + 24, 4, 30, lime, 2);
        text(ctx, row.name, x + 38, rowTop + 50, { family: "Geist", size: 30, width: 615, color: "#f5eeff", weight: 620 });
        text(ctx, formatRp(row.amount), x + width - 23, rowTop + 52, { family: "Geist", size: 38, color: lime, width: 250, align: "right" });
      } else {
        text(ctx, row.name, x + 24, rowTop + 29, { family: "Geist", size: 25, width: 421, color: "#f5eeff", weight: 580 });
        text(ctx, formatRp(row.amount), x + 24, rowTop + 64, { family: "Geist", size: 37, color: lime, width: 414 });
      }
    }
    y += Math.ceil(section.rows.length / columns) * rowHeight + gap;
  }
  catalogFooter(ctx, page, 1281, lilac);
}

function drawBlueStory(ctx: CanvasRenderingContext2D, page: PricePage, crest: HTMLImageElement, mascot: HTMLImageElement) {
  const { top, header, gap, rowHeight } = catalogLayout["story-blue"];
  const mint = "#a6f5dd";
  const navy = "#102446";
  ctx.fillStyle = verticalGradient(ctx, 0, 1920, ["#1d52ce", "#112b6b", "#101c38"]);
  ctx.fillRect(0, 0, 1080, 1920);
  box(ctx, 64, 115, 952, 491, "#2054d5", 28);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(599, 115, 417, 491, [0, 28, 28, 0]);
  ctx.clip();
  ctx.drawImage(mascot, 0, 0, mascot.width, mascot.width * 1.18, 599, 115, 417, 491);
  const blend = ctx.createLinearGradient(599, 0, 906, 0);
  blend.addColorStop(0, "#2054d5");
  blend.addColorStop(1, "#2054d500");
  ctx.fillStyle = blend;
  ctx.fillRect(599, 115, 417, 491);
  ctx.restore();
  ctx.drawImage(crest, 90, 142, 82, 64);
  text(ctx, "PAPASTORE", 188, 184, { family: "Geist", size: 27, color: "#eff7ff" });
  text(ctx, "LIST", 90, 337, { family: "Geist", size: 139, color: mint, weight: 800 });
  text(ctx, "HARGA", 85, 458, { family: "Geist", size: 139, color: "#f0f7ff", weight: 800 });
  box(ctx, 88, 496, 904, 86, "#101e43", 13);
  text(ctx, page.game, 113, 553, { family: "Geist", size: 46, color: "#f0f7ff", width: 850, weight: 760 });

  let y = top;
  for (const section of page.sections) {
    text(ctx, groupTitles[section.group].toUpperCase(), 64, y + 31, { family: "Geist", size: 26, color: mint });
    y += header;
    for (const row of section.rows) {
      box(ctx, 64, y, 952, rowHeight - 9, "#edf4fc", 12);
      box(ctx, 717, y, 299, rowHeight - 9, mint, 12);
      ctx.fillStyle = "#5c9c97";
      for (let dy = 7; dy < rowHeight - 11; dy += 9) ctx.fillRect(715, y + dy, 2, 4);
      text(ctx, row.name, 88, y + 38, { family: "Geist", size: 31, color: navy, width: 602, weight: 640 });
      text(ctx, formatRp(row.amount), 989, y + 38, { family: "Geist", size: 35, color: navy, align: "right", width: 248 });
      y += rowHeight;
    }
    y += gap;
  }
  catalogFooter(ctx, page, 1776, "#c6d8f6");
}

async function drawCatalog(ctx: CanvasRenderingContext2D, page: PricePage, layout: CatalogLayout, crest: HTMLImageElement) {
  await document.fonts.load("700 40px Geist");
  if (layout === "editorial") {
    await document.fonts.load("400 100px 'Instrument Serif'");
    drawEditorial(ctx, page, crest);
  } else if (layout === "neon-grid") drawNeonGrid(ctx, page, crest);
  else drawBlueStory(ctx, page, crest, await loadImage("/papastore-mascot.webp"));
}

function drawReceipt(ctx: CanvasRenderingContext2D, page: ReceiptPage, crest: HTMLImageElement) {
  const order = page.receipt;
  const { width, height } = ctx.canvas;
  const edge = { x: 69, y: 69, width: 979, height: height - 139 };
  const left = 117;
  const right = 1000;
  const paperInk = "#211d15";
  const paperMuted = "#625646";
  const write = (label: string, x: number, y: number, options: Parameters<typeof text>[4] = {}) =>
    text(ctx, label, x, y, { family: "Geist, Arial", color: paperInk, ...options });
  const rule = (y: number) => {
    ctx.fillStyle = "#dfd4be";
    ctx.fillRect(left, y, right - left, 2);
  };

  ctx.fillStyle = verticalGradient(ctx, 0, height, ["#30271b", "#161411", "#111013"]);
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(edge.x, edge.y, edge.width, edge.height, 34);
  ctx.clip();
  ctx.fillStyle = "#fcf5e6";
  ctx.fillRect(edge.x, edge.y, edge.width, edge.height);

  ctx.fillStyle = verticalGradient(ctx, edge.y, 307, ["#3a2a1a", "#221b17", "#171515"]);
  ctx.fillRect(edge.x, edge.y, edge.width, 309);
  ctx.save();
  ctx.translate(937, 220);
  ctx.rotate(Math.PI / 4);
  for (const [i, width] of [28, 9, 7, 4].entries()) {
    ctx.fillStyle = ["#fce0a420", "#ffd78c43", "#ffd78c22", "#ffd78c19"][i];
    ctx.fillRect(i * 27, -250, width, 480);
  }
  ctx.restore();
  ctx.fillStyle = "#c99e56";
  ctx.fillRect(edge.x, 373, edge.width, 4);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left, 112, 112, 101, 16);
  ctx.clip();
  ctx.drawImage(crest, left, 112, 112, 101);
  ctx.restore();
  write("PAPASTORE", 253, 178, { size: 32, width: 334, weight: 780, color: "#ffe7bc" });

  const status = order.partial ? "Berhasil sebagian" : "Berhasil";
  const badgeWidth = order.partial ? 300 : 173;
  const badgeX = right - badgeWidth;
  const statusColor = order.partial ? "#ffe0a3" : "#c9f7d6";
  box(ctx, badgeX, 135, badgeWidth, 57, order.partial ? "#603a20" : "#1f4233", 28);
  box(ctx, badgeX + 12, 148, 30, 30, statusColor, 15);
  ctx.strokeStyle = order.partial ? "#603a20" : "#1f4233";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (order.partial) {
    ctx.moveTo(badgeX + 20, 163);
    ctx.lineTo(badgeX + 34, 163);
  } else {
    ctx.moveTo(badgeX + 20, 163);
    ctx.lineTo(badgeX + 25, 167);
    ctx.lineTo(badgeX + 34, 158);
  }
  ctx.stroke();
  write(status, badgeX + 52, 173, { size: 26, width: badgeWidth - 64, color: statusColor, weight: 680 });
  write("Bukti top-up", left, 310, { size: 81, width: 805, weight: 800, color: "#fff6e2" });

  write("Nomor invoice", left, 440, { size: 27, color: paperMuted, weight: 540 });
  write("Waktu transaksi", right, 440, { size: 27, color: paperMuted, weight: 540, align: "right" });
  write(order.invoice, left, 484, { size: 36, width: 456 });
  write(formatWib(order.completedAt), right, 484, { size: 32, width: 390, align: "right" });
  rule(520);
  write(order.game, left, 598, { size: 53, width: 875, weight: 800 });
  write(order.variant + " × " + order.quantity, left, 653, { size: 36, width: 860, weight: 600, color: paperMuted });
  rule(688);

  const fields = [["UID", order.target], ["Zone ID", order.zone], ["Nickname", order.nickname]] as const;
  for (const [index, [label, value]] of fields.filter(([, value]) => Boolean(value)).entries()) {
    const y = 758 + index * 72;
    if (index) rule(y - 46);
    write(label, left, y, { size: 30, color: paperMuted, weight: 520 });
    write(value!, right, y, { size: 37, width: 685, align: "right", weight: 660 });
  }

  if (order.partial) {
    box(ctx, left, 932, right - left, 65, "#f4e3c5", 12);
    write("Terkirim " + order.delivered + " dari " + order.quantity, left + 19, 975, { size: 28, color: "#604619", width: 540 });
    write("Gagal " + order.failed, right - 19, 975, { size: 28, color: "#875038", width: 265, align: "right" });
  }

  if (order.retailTotal !== null) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#bfab89";
    ctx.setLineDash([9, 11]);
    ctx.beginPath();
    ctx.moveTo(left, 1041);
    ctx.lineTo(right, 1041);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#171613";
    for (const x of [edge.x, edge.x + edge.width]) {
      ctx.beginPath();
      ctx.arc(x, 1041, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    box(ctx, left, 1085, right - left, 196, "#efe1c2", 20);
    write("Total dibayar pelanggan", left + 31, 1149, { size: 31, color: paperMuted, weight: 580 });
    write(formatRp(order.retailTotal), left + 28, 1234, { size: 68, width: right - left - 57, weight: 800 });
  }
  ctx.restore();
}

export async function renderPoster(canvas: HTMLCanvasElement, page: PosterPage) {
  const { width, height } = posterDimensions(page);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser tidak dapat merender poster.");
  if (page.kind === "prices") {
    if (isArenaLayout(page.layout)) return drawArena(ctx, page, page.layout);
    const crest = await loadImage("/papastore-crest.webp");
    if (page.layout !== "classic") return drawCatalog(ctx, page, page.layout, crest);
    drawPrices(ctx, page, crest);
    return;
  }
  const crest = await loadImage("/papastore-crest.webp");
  await document.fonts.load("700 40px Geist").catch(() => []);
  drawReceipt(ctx, page, crest);
}

async function canvasBlob(canvas: HTMLCanvasElement, mime: string) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Gambar gagal dibuat.")), mime, 0.95,
  ));
}

export type PosterFormat = "png" | "jpeg" | "pdf";

async function receiptPdf(png: Blob) {
  const [{ PDFDocument, PageSizes }, image] = await Promise.all([
    import("pdf-lib"), png.arrayBuffer(),
  ]);
  const pdf = await PDFDocument.create();
  const imageObject = await pdf.embedPng(image);
  const page = pdf.addPage(PageSizes.A4);
  const { width, height } = imageObject.scaleToFit(page.getWidth() - 48, page.getHeight() - 48);
  page.drawImage(imageObject, { x: (page.getWidth() - width) / 2, y: (page.getHeight() - height) / 2, width, height });
  return new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" });
}

export function posterFiles(canvas: HTMLCanvasElement, receipt: boolean): Partial<Record<PosterFormat, Promise<Blob>>> {
  const png = canvasBlob(canvas, "image/png");
  return {
    png,
    jpeg: canvasBlob(canvas, "image/jpeg"),
    pdf: receipt ? png.then(receiptPdf) : undefined,
  };
}
