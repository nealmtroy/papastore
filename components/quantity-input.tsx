"use client";

import { useId } from "react";

export function QuantityInput({ value, min, max, onChange }: {
  value: string;
  min: number;
  max: number;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const count = value === "" ? null : Number(value);
  const invalid = count !== null && (count < min || count > max);

  function adjust(direction: 1 | -1) {
    const next = count === null ? min : Math.min(max, Math.max(min, count + direction));
    onChange(String(next));
  }

  return <div className="quantity">
    <label htmlFor={id}>Jumlah</label>
    <div className="quantity-controls">
      <input id={id} type="text" inputMode="numeric" pattern="[0-9]+" autoComplete="off"
        required maxLength={12} value={value} aria-invalid={invalid || undefined}
        aria-describedby={invalid ? id + "-range" : undefined}
        onChange={(event) => {
          if (/^\d*$/.test(event.target.value)) onChange(event.target.value);
        }} />
      <button type="button" aria-label="Tambah jumlah" onClick={() => adjust(1)}
        disabled={count !== null && count >= max}>+</button>
      <button type="button" aria-label="Kurangi jumlah" onClick={() => adjust(-1)}
        disabled={count === null || count <= min}>−</button>
    </div>
    {invalid && <small id={id + "-range"} className="quantity-error">Jumlah harus antara {min} dan {max}.</small>}
  </div>;
}
