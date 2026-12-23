export const fmt = (d) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const daysBetween = (a, b = new Date()) => Math.round((new Date(b) - new Date(a)) / 864e5);

export const countBy = (arr, fn) =>
  arr.reduce((o, x) => {
    [].concat(fn(x)).forEach((k) => k && (o[k] = (o[k] || 0) + 1));
    return o;
  }, {});

export const avgDaysToClose = (list) => {
  const res = list.filter((c) => c.status === "Resolved" && c.closure_date);
  return res.length ? (res.reduce((s, c) => s + daysBetween(c.received_date, c.closure_date), 0) / res.length).toFixed(1) : "—";
};

export const slaClass = (s) =>
  ({ Met: "ok", "On Track": "ok", "At Risk": "warn", Overdue: "bad", Missed: "bad" }[s] || "neutral");

export const capaClass = (s) => ({ Done: "ok", Overdue: "bad" }[s] || "warn");

export const SEV_COLOR = { High: "#dc2626", Moderate: "#d97706", Low: "#0284c7" };
export const STATUS_COLOR = {
  Open: "#dc2626", Investigating: "#d97706", "CAPA Pending": "#7c3aed",
  Resolved: "#16a34a", Reopened: "#e11d48", Rejected: "#94a3b8",
};

export const allActions = (list) => list.flatMap((c) => c.actions.map((a, i) => ({ ...a, c, i })));

export const buildQuery = (obj) => {
  const q = new URLSearchParams(Object.entries(obj).filter(([, v]) => v));
  const s = q.toString();
  return s ? `?${s}` : "";
};
