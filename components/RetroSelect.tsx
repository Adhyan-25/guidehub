"use client";

// A dropdown that looks retro when open too (native <select> lists can't be styled in most browsers).
// Keyboard: arrows / Home / End move, Enter or Space picks, Escape closes.

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface RetroOption<T> {
  value: T;
  label: string;
  title?: string;
}

export function RetroSelect<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: RetroOption<T>[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const show = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (i: number) => {
    setOpen(false);
    if (options[i] && options[i].value !== value) onChange(options[i].value);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Tab") return setOpen(false);
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = options.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) setActive(moves[e.key]);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape") setOpen(false);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        title={current?.title}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className={`retro-sm retro-select ${className}`}
      >
        <span className="truncate">{current?.label}</span>
      </button>
      {open && (
        <ul id={id} role="listbox" aria-label={label} className="retro-list scroll-thin">
          {options.map((o, i) => (
            <li
              key={String(o.value)}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              title={o.title}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(i)}
              className={o.value === value ? "bg-sun" : i === active ? "bg-sun-soft" : ""}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
