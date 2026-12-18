"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { errorMessage, studioRequest } from "@/lib/client";
import { formatRp, sellPrice } from "@/lib/domain";
import type { Game, Pricing, Product } from "@/lib/models";
import type { PricePage } from "@/lib/posters";
import { buildPricePages, defaultPriceLayout, priceLayoutInfo, priceLayouts, type PriceLayout, type PriceRow } from "@/lib/price-layouts";
import { GamePicker } from "./game-picker";
import { PosterPreview } from "./poster-preview";

export function PricingPane() {
  const [game, setGame] = useState<Game | null>(null);
  const [chosenLayout, setChosenLayout] = useState<PriceLayout | null>(null);
  const layout = chosenLayout ?? defaultPriceLayout(game?.slug ?? "");
  return <div className="pricing-page">
    <header className="pricing-title">
      <div>
        <h1>List Harga</h1>
        <p className="muted">Atur harga jual per nominal dan buat poster yang siap dibagikan.</p>
      </div>
      <span className="pricing-format">Ekspor PNG / JPEG</span>
    </header>
    <GamePicker selected={game?.slug ?? ""} onSelect={setGame} toolbar />
    <fieldset className="panel poster-layout-controls">
      <legend className="sr-only">Template poster</legend>
      <h2>Template poster</h2>
      <div className="poster-layout-options">
        {priceLayouts.map((item) => <label key={item.id} className="poster-layout-option">
          <input type="radio" name="price-layout" value={item.id} checked={layout === item.id}
            onChange={() => setChosenLayout(item.id)} />
          <span className={"layout-miniature miniature-" + item.id} aria-hidden="true">
            <i /><i /><i /><i />
          </span>
          <span><strong>{item.name}</strong><small>{item.description}</small></span>
        </label>)}
      </div>
    </fieldset>
    {game ? <PricingEditor key={game.slug} game={game} layout={layout} /> :
      <div className="pricing-workbench">
        <section className="editor pricing-idle">
          <h2>Harga jual</h2><p className="muted">Pilih game untuk melihat nominal dan mengatur markup.</p>
        </section>
        <PricePreviewEmpty layout={layout} />
      </div>}
  </div>;
}

function PricePreviewEmpty({ layout }: { layout: PriceLayout }) {
  const { width, height } = priceLayoutInfo(layout);
  return <section className="panel pricing-preview-empty" aria-label="Preview list harga">
    <header><h2>Preview poster</h2><span className="meta">{width} × {height} px</span></header>
    <div className="pricing-preview-surface">
      <div className="pricing-paper" style={{ aspectRatio: width + "/" + height }}><img src="/papastore-crest.webp" width="83" height="64" alt="" /></div>
      <p className="muted">Preview muncul setelah poster dibuat.</p>
    </div>
  </section>;
}

function PricingEditor({ game, layout }: { game: Game; layout: PriceLayout }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [mode, setMode] = useState<Pricing["mode"]>("fixed");
  const [amount, setAmount] = useState("");
  const [overrideFields, setOverrideFields] = useState<Record<string, string>>({});
  const [included, setIncluded] = useState<Set<string> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [poster, setPoster] = useState<{ rows: PriceRow[]; version: number; generatedAt: string } | null>(null);
  const previewColumn = useRef<HTMLDivElement>(null);
  const gameName = product?.name ?? game.name;
  const hasZone = product?.hasZone ?? game.hasZone;
  const available = product?.variants.filter((item) => item.available) ?? [];
  const includedCount = available.filter((item) => included?.has(item.id) ?? true).length;
  const pages = useMemo((): PricePage[] => {
    if (!poster) return [];
    const groups = buildPricePages(poster.rows, layout);
    return groups.map((sections, index) => ({
      kind: "prices", game: gameName, slug: game.slug, hasZone, layout, sections,
      page: index + 1, total: groups.length, generatedAt: poster.generatedAt,
    }));
  }, [game.slug, gameName, hasZone, layout, poster]);

  useEffect(() => {
    if (poster && window.matchMedia("(max-width: 730px)").matches) {
      previewColumn.current?.scrollIntoView({ block: "start" });
    }
  }, [poster]);

  useEffect(() => {
    const abort = new AbortController();
    const slug = encodeURIComponent(game.slug);
    Promise.all([
      studioRequest<Product>("product/" + slug, { signal: abort.signal }),
      studioRequest<Pricing>("pricing/" + slug, { signal: abort.signal }),
    ]).then(([product, pricing]) => {
      if (abort.signal.aborted) return;
      setProduct(product);
      setMode(pricing.mode);
      setAmount(String(pricing.amount));
      setOverrideFields(Object.fromEntries(Object.entries(pricing.overrides).map(([id, price]) => [id, String(price)])));
    }).catch((error) => { if (!abort.signal.aborted) setError(errorMessage(error)); });
    return () => abort.abort();
  }, [game.slug, reload]);

  function update() {
    setError("");
    setNotice("");
    setPoster(null);
  }

  function reloadAll() {
    update();
    setProduct(null);
    setReload((number) => number + 1);
  }

  function pricing(): Pricing {
    const parsedAmount = amount === "" ? 0 : Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0 ||
      (mode === "fixed" && (!Number.isSafeInteger(parsedAmount) || parsedAmount > 999_999_999)) ||
      (mode === "percent" && (parsedAmount > 1000 || !/^\d+(?:\.\d{1,2})?$/.test(amount || "0")))) {
      throw new Error("Periksa nilai markup.");
    }
    const overrides: Pricing["overrides"] = Object.fromEntries(
      Object.entries(overrideFields).filter(([, field]) => field !== "").map(([id, field]) => {
        const value = Number(field);
        if (!Number.isSafeInteger(value) || value < 1 || value > 999_999_999_999) {
          throw new Error("Isi harga manual dengan rupiah bulat atau kosongkan kolomnya.");
        }
        return [id, value];
      }),
    );
    return { mode, amount: parsedAmount, overrides };
  }

  function makePoster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product) return;
    setError("");
    try {
      const settings = pricing();
      const rows = available.filter((item) => included?.has(item.id) ?? true).map((item) => ({
        name: item.name, amount: sellPrice(item.price, settings, item.id),
      }));
      if (!rows.length) throw new Error("Pilih nominal yang ingin dimasukkan ke poster.");
      setPoster((latest) => ({
        version: (latest?.version ?? 0) + 1,
        rows, generatedAt: new Date().toISOString(),
      }));
    } catch (error) { setError(errorMessage(error)); }
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await studioRequest<Pricing>("pricing/" + encodeURIComponent(game.slug), { body: pricing() });
      setNotice("Aturan harga tersimpan.");
    } catch (error) { setError(errorMessage(error)); }
    finally { setSaving(false); }
  }

  function toggleVariant(id: string, checked: boolean) {
    setIncluded((current) => {
      const next = new Set(current ?? available.map((item) => item.id));
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
    update();
  }

  let settings: Pricing | null = null;
  try { settings = pricing(); } catch { /* Incomplete amounts are handled by browser validation and on submit. */ }

  return <div className="pricing-workbench">
    <section className="panel editor pricing-editor">
      <div className="panel-heading">
        <h2>{product?.name ?? game.name}</h2>
        {product && <button className="quiet" type="button" onClick={reloadAll} disabled={saving}>Muat ulang</button>}
      </div>
      {!product && !error && <p className="muted" role="status">Memuat nominal dan aturan harga…</p>}
      {!product && error && <button onClick={reloadAll}>Coba lagi</button>}
      {product && <form className="stack" onSubmit={makePoster}>
        <fieldset className="stack" disabled={saving}>
          <div className="input-pair">
            <label>Jenis markup<select value={mode} onChange={(event) => {
              setMode(event.target.value as Pricing["mode"]); setAmount(""); update();
            }}><option value="fixed">Rupiah (Rp)</option><option value="percent">Persentase (%)</option></select></label>
            <label>Nilai markup<input type="number" min="0" max={mode === "fixed" ? "999999999" : "1000"}
              step={mode === "fixed" ? "1" : "0.01"} value={amount} placeholder="0"
              onChange={(event) => { setAmount(event.target.value); update(); }} /></label>
          </div>
          <div className="inline-actions pricing-actions">
            <button type="submit" className="primary" disabled={!includedCount}>Generate list harga</button>
            <button type="button" onClick={save}>{saving ? "Menyimpan…" : "Simpan aturan"}</button>
          </div>
          <div className="poster-variant-toolbar">
            <span className="meta">{includedCount} dari {available.length} nominal untuk poster</span>
            <div className="inline-actions">
              <button type="button" className="quiet" disabled={includedCount === available.length}
                onClick={() => { setIncluded(null); update(); }}>Pilih semua</button>
              <button type="button" className="quiet" disabled={!includedCount}
                onClick={() => { setIncluded(new Set()); update(); }}>Kosongkan pilihan</button>
            </div>
          </div>
          <div className="price-grid" role="table" aria-label="Harga nominal">
            <div className="price-row price-head" role="row">
              <span role="columnheader">Nominal</span><span role="columnheader">Modal</span>
              <span role="columnheader">Harga manual</span><span role="columnheader">Harga jual</span>
            </div>
            {product.variants.map((variant) => <div className="price-row" role="row" key={variant.id}>
              <span role="cell" className="poster-variant-name">
                <label>
                  <input type="checkbox" aria-label={"Masukkan " + variant.name + " ke poster"}
                    checked={variant.available && (included?.has(variant.id) ?? true)}
                    disabled={!variant.available}
                    onChange={(event) => toggleVariant(variant.id, event.target.checked)} />
                  <span>{variant.name}{!variant.available && <small>Tidak tersedia</small>}</span>
                </label>
              </span>
              <span role="cell" data-label="Modal">{formatRp(variant.price)}</span>
              <span role="cell" data-label="Harga manual"><input type="number" min="1" max="999999999999" step="1"
                aria-label={"Harga manual " + variant.name} placeholder="Ikuti markup"
                value={overrideFields[variant.id] ?? ""} onChange={(event) => {
                  setOverrideFields((old) => ({ ...old, [variant.id]: event.target.value })); update();
                }} /></span>
              <strong role="cell" data-label="Harga jual">{settings ? formatRp(sellPrice(variant.price, settings, variant.id)) : "—"}</strong>
            </div>)}
          </div>
        </fieldset>
      </form>}
      {notice && <p className="feedback success pane-message" role="status">{notice}</p>}
      {error && <p className="feedback error pane-message" role="alert">{error}</p>}
    </section>
    <div className="pricing-preview-column" ref={previewColumn}>
      {poster ? <PosterPreview key={layout + "-" + poster.version} pages={pages}
        fileName={"PapaStore-Harga-" + game.slug + (layout === "classic" ? "" : "-" + layout)} /> :
        <PricePreviewEmpty layout={layout} />}
    </div>
  </div>;
}
