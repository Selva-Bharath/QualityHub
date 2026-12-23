import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, downloadCsv } from "../api";
import Icon from "../components/Icon.jsx";
import { Empty, SevPill, SlaPill, StatusPill } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";
import { buildQuery, fmt } from "../utils";

const KEYS = ["q", "publisher", "stage", "severity", "view"];

// stage tabs (replace the old Investigations / CAPA Tracker / SLA Monitor pages)
const VIEWS = [
  ["", "All", () => true],
  ["active", "In progress", (c) => c.is_open],
  ["rca", "Awaiting root cause", (c) => ["Open", "Investigating", "Reopened"].includes(c.status)],
  ["capa", "CAPA Pending", (c) => c.status === "CAPA Pending"],
  ["resolved", "Resolved", (c) => !c.is_open],
  ["sla", "SLA at risk / overdue", (c) => c.is_open && ["At Risk", "Overdue"].includes(c.sla.state)],
];
const PAGE = 15;
const SEV_RANK = { High: 0, Moderate: 1, Low: 2 };
const SLA_RANK = { Overdue: 0, "At Risk": 1, "On Track": 2, Missed: 3, Met: 4, "N/A": 5 };

const SORTERS = {
  cc_no: (c) => c.cc_no,
  received_date: (c) => c.received_date,
  publisher_name: (c) => c.publisher_name,
  teams: (c) => (c.teams || []).map((t) => t.name).join(", "),
  severity: (c) => SEV_RANK[c.severity],
  status: (c) => c.status,
  sla: (c) => SLA_RANK[c.sla.state],
  analyst: (c) => (c.analysts || []).join(", ") || "~",
};

export default function Register() {
  const { complaints, masters, me, setOpenId, toast } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const [pubs, setPubs] = useState([]);
  const [rows, setRows] = useState(complaints);
  const [wide, setWide] = useState(false);
  const [sort, setSort] = useState({ key: "received_date", dir: -1 });
  const [page, setPage] = useState(0);

  useEffect(() => { api.get("/publishers").then(setPubs); }, []);
  const serverQuery = buildQuery({ q: f.q, publisher: f.publisher, stage: f.stage, severity: f.severity });
  useEffect(() => {
    const t = setTimeout(() => api.get("/complaints" + serverQuery).then(setRows).catch((e) => toast(e.message)), 250);
    return () => clearTimeout(t);
  }, [serverQuery, complaints, toast]);
  useEffect(() => setPage(0), [serverQuery, f.view, sort]);

  const set = (k) => (e) => {
    const v = e.target.type === "checkbox" ? (e.target.checked ? "1" : "") : e.target.value;
    const next = new URLSearchParams(params);
    v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };
  const clear = () => setParams({}, { replace: true });
  const active = KEYS.some((k) => k !== "view" && f[k]);
  const setView = (v) => { const next = new URLSearchParams(params); v ? next.set("view", v) : next.delete("view"); setParams(next, { replace: true }); };

  const sorted = useMemo(() => {
    const get = SORTERS[sort.key];
    const inView = (VIEWS.find(([k]) => k === f.view) || VIEWS[0])[2];
    return rows.filter(inView)
      .slice().sort((a, b) => (get(a) > get(b) ? 1 : get(a) < get(b) ? -1 : 0) * sort.dir);
  }, [rows, sort, f.view]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const view = sorted.slice(page * PAGE, page * PAGE + PAGE);

  const Th = ({ k, children }) => (
    <th className={k ? "sortable" : ""} onClick={k ? () => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : 1 })) : undefined}>
      {children}{k && sort.key === k && <span className="sort">{sort.dir > 0 ? "▲" : "▼"}</span>}
    </th>
  );
  const acts = (c, t) => c.actions.filter((a) => a.type === t).map((a) => a.text).join("; ") || "-";

  return (
    <>
      <div className="view-tabs">
        {VIEWS.map(([k, label, fn]) => (
          <button key={k || "all"} className={`view-tab ${f.view === k ? "on" : ""} ${k === "sla" ? "warn" : ""}`} onClick={() => setView(k)}>
            {label}<span>{rows.filter(fn).length}</span>
          </button>
        ))}
      </div>
      <div className="toolbar card" style={{ padding: 12 }}>
        <div className="filters">
          <div className="input-icon"><Icon name="search" size={15} />
            <input placeholder="CC No, Job, Description…" value={f.q} onChange={set("q")} /></div>
          <select value={f.publisher} onChange={set("publisher")}><option value="">All Publishers</option>{pubs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select value={f.stage} onChange={set("stage")}><option value="">All Stages</option>{masters.stages.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={f.severity} onChange={set("severity")}><option value="">All Severity</option>{masters.severities.map((s) => <option key={s}>{s}</option>)}</select>
          <label className="check"><input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} /> Excel columns</label>
          {active && <button className="btn btn-sm btn-ghost" onClick={clear}><Icon name="x" size={13} /> Clear</button>}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => downloadCsv(serverQuery).catch((e) => toast(e.message))}>Export CSV</button>
          {me.canIntake && <button className="btn btn-primary" onClick={() => nav("/new")}><Icon name="plus" size={15} /> New</button>}
        </div>
      </div>

      <div className={`table-wrap${wide ? " wide" : ""}`}>
        <table>
          <thead><tr>
            <Th k="cc_no">CC No.</Th><Th k="received_date">Received</Th><Th k="publisher_name">Publisher</Th><Th>Job Number</Th>
            <Th k="teams">Team</Th><Th>Description</Th><Th k="severity">Severity</Th>
            {wide ? <><Th>Root Cause</Th><Th>Impact</Th><Th>Corrective Action</Th><Th>Preventive Action</Th><Th>Employee</Th>
              <Th k="status">Status</Th><Th>Closure Date</Th><Th k="analyst">Analysed by</Th></>
              : <><Th k="status">Status</Th><Th k="sla">SLA</Th><Th k="analyst">Analyst</Th></>}
          </tr></thead>
          <tbody>
            {view.length ? view.map((c) => (
              <tr key={c.id} className="click" onClick={() => setOpenId(c.id)}>
                <td><b>{c.cc_no}</b> {c.is_repeat && <span className="pill bad">Repeat</span>}</td>
                <td>{fmt(c.received_date)}</td><td>{c.publisher_name}</td><td><code>{c.job_number}</code></td><td>{(c.teams || []).map((t) => <div key={t.id} className="nowrap">{t.name.replace(/ Team$/, "")}</div>)}</td>
                {wide ? <>
                  <td>{c.description}</td><td><SevPill s={c.severity} /></td><td>{c.root_cause || "-"}</td><td>{c.impact || "-"}</td>
                  <td>{acts(c, "Corrective")}</td><td>{acts(c, "Preventive")}</td><td>{c.employees.join(", ") || "-"}</td>
                  <td><StatusPill s={c.status} /></td><td>{fmt(c.closure_date)}</td><td>{(c.analysts || []).join(", ") || "-"}</td>
                </> : <>
                  <td><div className="clip" title={c.description}>{c.description}</div></td><td><SevPill s={c.severity} /></td>
                  <td><StatusPill s={c.status} /></td><td><SlaPill s={c.sla.state} /></td>
                  <td>{(c.analysts || []).join(", ") || <span className="pill warn">Unassigned</span>}</td>
                </>}
              </tr>)) : <Empty cols={wide ? 15 : 10} text={active ? "No customer complaints match the filters" : "No customer complaints yet"} />}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <span className="hint">{sorted.length} customer complaint{sorted.length === 1 ? "" : "s"} · {me.name} sees {me.scope}</span>
        {pages > 1 && (
          <div className="pager-btns">
            <button className="btn btn-sm btn-secondary" disabled={!page} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span className="hint">Page {page + 1} of {pages}</span>
            <button className="btn btn-sm btn-secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        )}
      </div>
    </>
  );
}
