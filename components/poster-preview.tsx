"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/client";
import { safeName } from "@/lib/domain";
import { posterDimensions, posterFiles, renderPoster, type PosterFormat, type PosterPage } from "@/lib/posters";

type Files = { page: PosterPage; urls: Partial<Record<PosterFormat, string>> };

export function PosterPreview({ pages, fileName }: { pages: PosterPage[]; fileName: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [files, setFiles] = useState<Files | null>(null);
  const [error, setError] = useState<{ page: PosterPage; text: string } | null>(null);
  const page = pages[index] ?? pages[0];
  const urls = files?.page === page ? files?.urls : null;

  useEffect(() => {
    const visible = canvas.current;
    if (!visible || !page) return;
    const source = document.createElement("canvas");
    let canceled = false;
    const created: string[] = [];

    renderPoster(source, page).then(() => {
      if (canceled) return;
      visible.width = source.width;
      visible.height = source.height;
      visible.getContext("2d")?.drawImage(source, 0, 0);
      for (const [key, file] of Object.entries(posterFiles(source, page.kind === "receipt"))) {
        if (!file) continue;
        file.then((blob) => {
          if (canceled) return;
          const url = URL.createObjectURL(blob);
          created.push(url);
          setFiles((previous) => ({
            page,
            urls: { ...(previous?.page === page ? previous.urls : {}), [key]: url },
          }));
        }).catch(() => {
          if (!canceled) setError({ page, text: "Gagal menyiapkan berkas " + key.toUpperCase() + "." });
        });
      }
    }).catch((error) => {
      if (!canceled) setError({ page, text: errorMessage(error) });
    });
    return () => {
      canceled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [page]);

  if (!page) return null;
  const { width, height } = posterDimensions(page);
  const name = safeName(fileName) + (pages.length > 1 ? "-" + (index + 1) : "");
  const formats: PosterFormat[] = page.kind === "receipt" ? ["png", "jpeg", "pdf"] : ["png", "jpeg"];

  function changePage(next: number) {
    setFiles(null);
    setError(null);
    setIndex(next);
  }

  return <section className="panel preview">
    <div className="panel-heading">
      <h2>Preview {page.kind === "receipt" ? "receipt" : "list harga"}</h2>
      {pages.length > 1 && <span className="meta">{index + 1} / {pages.length}</span>}
    </div>
    <div className="preview-stage">
      <canvas ref={canvas} width={width} height={height}
        role="img" aria-label={page.kind === "receipt" ? "Receipt " + page.receipt.invoice :
          "List harga " + page.game + ", halaman " + (index + 1)} />
    </div>
    {pages.length > 1 && <div className="pagination">
      <button disabled={index === 0} onClick={() => changePage(index - 1)}>Sebelumnya</button>
      <span>Halaman {index + 1}</span>
      <button disabled={index >= pages.length - 1} onClick={() => changePage(index + 1)}>Berikutnya</button>
    </div>}
    <div className="download-actions">
      {formats.map((format) => {
        const label = "Unduh " + format.toUpperCase();
        const url = urls?.[format];
        return url ? <a className="download-link" key={format} href={url} download={name + "." + format}>{label}</a> :
          <button key={format} disabled>{label}</button>;
      })}
    </div>
    {error?.page === page && <p className="feedback error" role="alert">{error.text}</p>}
  </section>;
}
