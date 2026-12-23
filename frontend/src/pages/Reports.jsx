import { useState } from "react";
import { downloadCsv } from "../api";
import { Bars, Card, Kpis } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";
import { avgDaysToClose, buildQuery, countBy } from "../utils";

export default function Reports() {
  const { complaints, toast } = useApp();
  const [f, setF] = useState({ publisher: "", from: "", to: "" });
  const pubs = [...new Map(complaints.map((c) => [c.publisher_id, c.publisher_name])).entries()];
  const d = complaints.filter((c) => (!f.publisher || String(c.publisher_id) === f.publisher)
    && (!f.from || c.received_date >= f.from) && (!f.to || c.received_date <= f.to));
  const res = d.filter((c) => c.status === "Resolved");
  const valid = d.filter((c) => c.status !== "Rejected");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const score = pubs.map(([id, name]) => {
    const pc = d.filter((c) => c.publisher_id === id);
    const high = pc.filter((c) => c.severity === "High").length;
    const rep = pc.filter((c) => c.is_repeat).length;
    const grade = !pc.length ? "A" : high >= 2 || rep ? "C" : pc.length >= 3 ? "B" : "A";
    return { id, name, n: pc.length, high, open: pc.filter((c) => c.is_open).length, avg: avgDaysToClose(pc), rep, grade };
  }).filter((x) => x.n);

  return (
    <>
      <div className="toolbar">
        <div className="filters">
          <select value={f.publisher} onChange={set("publisher")}><option value="">All Publishers</option>{pubs.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          <input type="date" value={f.from} onChange={set("from")} /><input type="date" value={f.to} onChange={set("to")} />
        </div>
        <button className="btn btn-secondary" onClick={() => downloadCsv(buildQuery(f)).catch((e) => toast(e.message))}>⬇ Export Report</button>
      </div>
      <Kpis items={[
        ["Customer Complaints", d.length],
        ["Valid", valid.length, null, `${d.length - valid.length} rejected`],
        ["Repeat Issues", d.filter((c) => c.is_repeat).length, "var(--danger)"],
        ["Avg Days to Close", avgDaysToClose(d), "var(--info)"],
        ["Resolution Rate", d.length ? `${Math.round((res.length / d.length) * 100)}%` : "—", "var(--success)"],
      ]} />
      <div className="g2">
        <Card title="By Publisher"><Bars data={countBy(d, (c) => c.publisher_name)} /></Card>
        <Card title="Root Cause Categories (Pareto)"><Bars data={countBy(d.flatMap((c) => (c.root_cause_category || "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => ({ x }))), (r) => r.x)} color={() => "#7c3aed"} /></Card>
        <Card title="By Responsible Team"><Bars data={countBy(d.flatMap((c) => c.teams.map((t) => ({ ...c, _team: t.name }))), (c) => c._team)} color={() => "#ea7a1a"} /></Card>
        <Card title="Employee Involvement"><Bars data={countBy(d, (c) => c.employees)} color={() => "#0284c7"} /></Card>
      </div>
      <Card title="Publisher Quality Scorecard">
        <div className="table-wrap"><table>
          <thead><tr><th>Publisher</th><th>Customer Complaints</th><th>High</th><th>Open</th><th>Avg Days to Close</th><th>Repeat Issues</th><th>Rating</th></tr></thead>
          <tbody>{score.map((s) => (
            <tr key={s.id}><td><b>{s.name}</b></td><td>{s.n}</td><td>{s.high}</td><td>{s.open}</td><td>{s.avg}</td><td>{s.rep}</td>
              <td><span className={`pill ${s.grade === "A" ? "ok" : s.grade === "B" ? "warn" : "bad"}`}>{s.grade}</span></td></tr>))}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
