"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { errorMessage, studioRequest } from "@/lib/client";
import type { Game, Page } from "@/lib/models";
import { gameOrderPath } from "@/lib/studio-routes";

type PickerProps = { orderLinks: true; selected?: never; onSelect?: never; toolbar?: never } |
  { orderLinks?: false; selected: string; onSelect: (game: Game) => void; toolbar?: boolean };

export function GamePicker({ selected, onSelect, orderLinks = false, toolbar = false }: PickerProps) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [games, setGames] = useState<Page<Game> | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ search: search.trim(), page: String(page) });
      studioRequest<Page<Game>>("games?" + query, { signal: abort.signal })
        .then((result) => { if (!abort.signal.aborted) setGames(result); })
        .catch((error) => { if (!abort.signal.aborted) setError(errorMessage(error)); });
    }, search ? 260 : 0);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [search, page, reload]);

  function changePage(next: number) {
    setGames(null);
    setError("");
    setPage(next);
  }

  return <section className={"panel picker" + (toolbar ? " picker-toolbar" : orderLinks ? " picker-catalog" : "")}>
    <div className="panel-heading"><h2>Pilih game</h2></div>
    <label className="sr-only" htmlFor={searchId}>Cari game</label>
    <div className="search-field">
      <input id={searchId} type="search" placeholder="Cari game…" value={search} maxLength={80} onChange={(event) => {
        setGames(null); setError(""); setPage(1); setSearch(event.target.value);
      }} />
    </div>
    {error && <div className="feedback error" role="alert">{error} <button className="text-button" onClick={() => {
      setError(""); setReload((value) => value + 1);
    }}>Coba lagi</button></div>}
    {!games && !error && <p className="muted" role="status">Memuat game…</p>}
    {games && <div className="game-list">
      {games.items.map((game) => {
        const content = <>
        <span className="game-art" aria-hidden="true">
          <span>{game.name[0]}</span>
          {game.iconUrl && <img key={game.iconUrl} src={game.iconUrl} width="64" height="64"
            alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
            onError={(event) => { event.currentTarget.hidden = true; }} />}
        </span>
        <span className="game-label">
          <span className="game-name">{game.name}</span>
          {!game.available && <small>Tidak tersedia</small>}
        </span>
        </>;
        return orderLinks && game.available ?
          <Link key={game.slug} className="game-option" href={gameOrderPath(game.slug)} title={game.name}
            prefetch={false}>{content}</Link> :
          <button type="button" key={game.slug} className="game-option" aria-pressed={orderLinks ? undefined : selected === game.slug}
            disabled={!game.available} title={game.name} onClick={() => onSelect?.(game)}>{content}</button>;
      })}
      {!games.items.length && <p className="muted game-list-empty">Game tidak ditemukan.</p>}
    </div>}
    {games && (page > 1 || games.hasMore) && <div className="pagination">
      <button disabled={page <= 1} onClick={() => changePage(page - 1)}>Sebelumnya</button>
      <span>Halaman {page}</span>
      <button disabled={!games.hasMore} onClick={() => changePage(page + 1)}>Berikutnya</button>
    </div>}
  </section>;
}
