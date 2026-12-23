import { useEffect, useRef, useState } from "react";

/* Type-to-search picker.
   groups: [{label, items:[{value, label, sub}]}]  ->  onPick(value) */
export default function SearchSelect({ groups, onPick, placeholder = "Search…" }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const inp = useRef(null);
  useEffect(() => {
    const off = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) =>
    !needle || `${i.label} ${i.sub || ""}`.toLowerCase().includes(needle)) })).filter((g) => g.items.length);
  const flat = shown.flatMap((g) => g.items);
  const pick = (v) => { onPick(v); setQ(""); setHi(0); setOpen(false); inp.current && inp.current.blur(); };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && open && flat[hi]) { e.preventDefault(); pick(flat[hi].value); }
    else if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
  };
  let n = -1;
  return (
    <div className="ss" ref={box}>
      <input ref={inp} className="inline-input ss-input" placeholder={placeholder} value={q}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKey}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} />
      {open && (
        <div className="ss-menu">
          {shown.map((g) => (
            <div key={g.label}>
              {groups.length > 1 && <div className="ss-group">{g.label}</div>}
              {g.items.map((i) => { n += 1; const k = n; return (
                <div key={i.value} className={`ss-item ${k === hi ? "hi" : ""}`}
                  onMouseEnter={() => setHi(k)} onMouseDown={(e) => { e.preventDefault(); pick(i.value); }}>
                  <b>{i.label}</b>{i.sub && <small>{i.sub}</small>}
                </div>); })}
            </div>))}
          {!flat.length && <div className="ss-empty">No match for “{q}”</div>}
        </div>
      )}
    </div>
  );
}
