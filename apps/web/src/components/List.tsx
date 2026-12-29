"use client";

import { fa, ROWS } from "@lingos/core";
import { ChevronDown, Search as SearchIcon } from "lucide-react";
import { useState } from "react";
import { useWiped } from "@/lib/wiped";
import VoiceInput from "./VoiceInput";

/** State that is still there after the learner opens an item and comes back. It ends with the browser tab. */
export function useKept<T extends object>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return { ...initial, ...JSON.parse(sessionStorage.getItem(`lingos:${key}`) ?? "{}") };
    } catch {
      return initial;
    }
  });
  useWiped(() => setValue(initial));
  const set = (patch: Partial<T>) => {
    const next = { ...value, ...patch };
    setValue(next);
    try {
      sessionStorage.setItem(`lingos:${key}`, JSON.stringify(next));
    } catch {
      // Private windows may refuse. The list still works.
    }
  };
  return [value, set] as const;
}

/** Shows a few rows more. The whole list is never drawn at once. */
export function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (total <= shown) return total > ROWS ? <p className="muted small center">همهٔ {fa(total)} مورد را می‌بینی.</p> : null;
  return (
    <div className="center">
      <button type="button" className="btn ghost" onClick={onMore}>{fa(Math.min(ROWS, total - shown))} مورد دیگر</button>
      <p className="muted small">{fa(shown)} از {fa(total)}</p>
    </div>
  );
}

/** Pick one filter. Empty ones are left out, so there is never a tap that shows nothing. */
export function Chips<V extends string>({ label, value, options, onChange }: {
  label: string; value: V; options: { v: V; t: string; n?: number }[]; onChange: (v: V) => void;
}) {
  const list = options.filter((o) => o.n !== 0 || o.v === value);
  if (list.length < 2) return null;
  return (
    <div className="chips" role="group" aria-label={label}>
      {list.map((o) => (
        <button key={o.v} type="button" className="chip" aria-pressed={o.v === value} onClick={() => onChange(o.v)}>
          {o.t}{o.n !== undefined && <span> {fa(o.n)}</span>}
        </button>
      ))}
    </div>
  );
}

export const Search = ({ id, label, placeholder, value, onChange }: {
  id: string; label: string; placeholder?: string; value: string; onChange: (v: string) => void;
}) => (
  <div className="search">
    <SearchIcon size={20} aria-hidden />
    <VoiceInput voice={["fa", "en"]} id={id} type="search" dir="auto" autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search"
      aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} />
  </div>
);

/** A short row that opens in place, so the learner never loses their position in the list. */
export function Fold({ head, open, onToggle, children }: {
  head: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <li className="fold">
      <button type="button" className="fold-head" aria-expanded={open} onClick={onToggle}>{head}<ChevronDown className="chev" size={20} aria-hidden /></button>
      {open && <div className="fold-body">{children}</div>}
    </li>
  );
}
