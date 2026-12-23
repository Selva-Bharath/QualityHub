import { capaClass, slaClass } from "../utils";

export const SevPill = ({ s }) => <span className={`pill sev-${s}`}>{s}</span>;
export const StatusPill = ({ s }) => <span className={`pill st-${s.split(" ")[0]}`}>{s}</span>;
export const SlaPill = ({ s }) => <span className={`pill ${slaClass(s)}`}>{s}</span>;
export const CapaPill = ({ s }) => <span className={`pill ${capaClass(s)}`}>{s}</span>;
export const TypePill = ({ t }) => <span className={`pill ${t === "Corrective" ? "st-Investigating" : "st-CAPA"}`}>{t}</span>;

export function Kpis({ items }) {
  return (
    <div className="kpi-grid">
      {items.map(([label, value, color, sub, onClick]) => (
        <div className={`card kpi${onClick ? " clickable" : ""}`} key={label} onClick={onClick}
          style={{ "--accent": color || "var(--primary)" }}>
          <div className="kpi-label">{label}</div>
          <div className="kpi-value" style={{ color: color || "inherit" }}>{value}</div>
          {sub && <div className="kpi-sub">{sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function Bars({ data, color }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (!entries.length) return <div className="empty">No data</div>;
  return entries.map(([k, v]) => (
    <div className="bar-row" key={k}>
      <div className="nm" title={k}>{k}</div>
      <div className="tr">
        <div className="fl" style={{ width: `${(v / max) * 100}%`, background: color ? color(k) : undefined }} />
      </div>
      <div className="n">{v}</div>
    </div>
  ));
}

export function Meter({ pct, cls }) {
  const bg = cls === "bad" ? "#dc2626" : cls === "warn" ? "#d97706" : "#16a34a";
  return (
    <>
      <span className="meter"><div style={{ width: `${Math.min(100, pct)}%`, background: bg }} /></span>
      {pct}%
    </>
  );
}

export const Empty = ({ cols, text = "Nothing here" }) => (
  <tr><td colSpan={cols} className="empty">{text}</td></tr>
);

export const Card = ({ title, sub, right, children, style }) => (
  <div className="card" style={style}>
    {title && <h3>{title} {sub && <small>{sub}</small>}{right}</h3>}
    {children}
  </div>
);
