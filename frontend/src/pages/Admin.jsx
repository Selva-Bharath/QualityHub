import { useEffect, useState } from "react";
import { api } from "../api";
import { Card } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";

const PERMS = {
  "Project Manager": "Raise customer complaints; edit details & assign analyst on own customer complaints; sees own + reporting line",
  "Team Manager": "Team head / manager: adds own team's employees; head = that team's analyst; sees own teams + reporting line",
  "QA Analyst": "Root cause, CAPA plan, verify, change status",
  "Team Lead": "Can be picked as analyst (then does RCA/CAPA); complete own actions",
  Employee: "View tagged, complete own actions",
  Admin: "Everything (raise, edit, all complaints)",
};

export default function Admin() {
  const { me, masters, users } = useApp();
  const [tab, setTab] = useState("masters");
  if (me.role !== "ADMIN") return <div className="card">🔒 Administration is for Admin only.</div>;
  const T = (k, l) => <div className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</div>;

  return (
    <>
      <div className="tabs" style={{ margin: "0 0 16px" }}>
        {T("masters", "Masters")}{T("sla", "SLA Rules")}{T("users", "Users & Roles")}{T("teams", "Teams")}{T("stageTeams", "Stage Teams")}{T("cms", "cms_db Mapping")}
      </div>
      {tab === "masters" && (
        <div className="g2">
          {[["stages", "Production Stages (cms_db)"], ["severities", "Severity Levels"], ["rootCauses", "Root Cause Categories"], ["statuses", "Workflow Statuses"]].map(([k, l]) => (
            <Card key={k} title={l} sub={`${masters[k].length} items`}>
              <table><tbody>{masters[k].map((v) => <tr key={v}><td>{v}</td><td style={{ textAlign: "right" }}><span className="pill ok">Active</span></td></tr>)}</tbody></table>
            </Card>))}
          <div className="hint">Masters are defined in <code>backend/app/config.py</code>. Move to DB tables when admins need to edit them from the UI.</div>
        </div>
      )}
      {tab === "teams" && <TeamHeads />}
      {tab === "stageTeams" && <StageTeams />}
      {tab === "sla" && (
        <Card title="Closure SLA by Severity" style={{ maxWidth: 520 }}>
          <table><tbody>{Object.entries(masters.sla).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v} days</td></tr>)}
            <tr><td>"At Risk" warning</td><td>{masters.slaAtRiskPct}% used</td></tr></tbody></table>
          <div className="hint" style={{ marginTop: 10 }}>Edit in <code>SLA_DAYS</code> in backend/app/config.py</div>
        </Card>
      )}
      {tab === "users" && (
        <Card title="Users (from cms_db.employees)">
          <table>
            <thead><tr><th>Name</th><th>Designation</th><th>Team</th><th>Quality Hub Role</th><th>Permissions</th></tr></thead>
            <tbody>{users.map((u) => <tr key={u.id}><td><b>{u.name}</b></td><td>{u.role}</td><td>{u.team}</td><td>{u.qhRole}</td><td className="hint">{PERMS[u.qhRole]}</td></tr>)}</tbody>
          </table>
          <div className="hint" style={{ marginTop: 10 }}>Role mapping: <code>ROLE_MAP</code> in backend/app/permissions.py</div>
        </Card>
      )}
      {tab === "cms" && (
        <Card title={`cms_db tables used (read-only) — currently ${masters.cmsMode === "live" ? "LIVE" : "DEMO DATA"}`}>
          <table>
            <thead><tr><th>Source table</th><th>Used for</th><th>Columns (aliases)</th></tr></thead>
            <tbody>
              <tr><td><code>clients</code></td><td>Publisher dropdown, client contact</td><td>id, code, name, contact, email</td></tr>
              <tr><td><code>projects</code></td><td>Job dropdown (by publisher), job info</td><td>id, pub, no, title, author, isbn, pm, pages, stage, due</td></tr>
              <tr><td><code>stage_master</code></td><td>Production Stage dropdown</td><td>id, stage_name</td></tr>
              <tr><td><code>users.team</code></td><td>Responsible Team · managers = access_level 'Manager'</td><td>team, manager_ids, manager</td></tr>
              <tr><td><code>users</code></td><td>Login users, employees, analysts, CAPA owners</td><td>id, name, role, team</td></tr>
            </tbody>
          </table>
          <div className="hint" style={{ marginTop: 10 }}>SQL lives in <code>backend/app/cms_repository.py</code>. Quality Hub data is stored in one table: <code>qualityhub_db.qh_complaints</code>.</div>
        </Card>
      )}
    </>
  );
}


/* Which team works on each stage: stage_master.team in cms_db. Drives the New Complaint stage list. */
function StageTeams() {
  const { toast, reload } = useApp();
  const [rows, setRows] = useState([]);
  const [teams, setTeams] = useState([]);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState("");
  const [picked, setPicked] = useState(new Set());
  const [bulkTeam, setBulkTeam] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get("/admin/stages").then(setRows).catch((e) => toast(e.message));
    api.get("/teams").then(setTeams);
  }, [toast]);
  const save = async (s, team) => {
    try {
      await api.put(`/admin/stages/${s.id}`, { team });
      setRows((r) => r.map((x) => (x.id === s.id ? { ...x, team: team || null } : x)));
      toast(`${s.name} → ${team || "no team"}`);
      reload();
    } catch (e) { toast(e.message); }
  };
  const view = rows.filter((s) => s.name.toLowerCase().includes(q.toLowerCase())
    && (only === "" || (only === "none" ? !s.team : s.team === only)));
  const done = rows.filter((s) => s.team).length;
  const toggle = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = view.length > 0 && view.every((s) => picked.has(s.id));
  const toggleAll = () => setPicked((p) => { const n = new Set(p); view.forEach((s) => (allOn ? n.delete(s.id) : n.add(s.id))); return n; });
  const applyBulk = async () => {
    const ids = [...picked];
    if (!ids.length) return;
    setBusy(true);
    try {
      for (const id of ids) await api.put(`/admin/stages/${id}`, { team: bulkTeam });
      setRows((r) => r.map((x) => (picked.has(x.id) ? { ...x, team: bulkTeam || null } : x)));
      toast(`${ids.length} stage${ids.length > 1 ? "s" : ""} → ${bulkTeam || "any team"}`);
      setPicked(new Set());
      reload();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <Card title="Stage → Team" sub={`${done} of ${rows.length} stages linked`}>
      <div className="hint" style={{ marginBottom: 10 }}>
        The New Complaint form shows only the stages of the chosen team. A stage with no team shows for every team.
        Saved in <code>stage_master.team</code> (cms_db).
      </div>
      <div className="filters" style={{ marginBottom: 10 }}>
        <input placeholder="Search stage…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={only} onChange={(e) => setOnly(e.target.value)}>
          <option value="">All stages</option><option value="none">No team yet</option>
          {teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
        </select>
      </div>
      <div className="bulk-bar">
        <b>{picked.size} selected</b>
        <select value={bulkTeam} onChange={(e) => setBulkTeam(e.target.value)}>
          <option value="">— any team —</option>{teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
        </select>
        <button className="btn btn-primary btn-sm" disabled={!picked.size || busy} onClick={applyBulk}>{busy ? "Saving…" : "Set team for selected"}</button>
        {picked.size > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>Clear</button>}
      </div>
      <table>
        <thead><tr><th style={{ width: 34 }}><input type="checkbox" checked={allOn} onChange={toggleAll} title="Select all shown" /></th>
          <th>Stage</th><th style={{ width: 260 }}>Team</th></tr></thead>
        <tbody>{view.map((s) => (
          <tr key={s.id}><td><input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} /></td><td>{s.name}</td><td>
            <select value={s.team || ""} onChange={(e) => save(s, e.target.value)}>
              <option value="">— any team —</option>{teams.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select></td></tr>))}
        </tbody>
      </table>
    </Card>
  );
}


/* Per team: its heads (= who can be its analyst, and who adds its employees) and whether it is offered
   as a Responsible Team. Saved in qh_team_settings (cms_db). A team with no heads falls back to its TLs / managers. */
function TeamHeads() {
  const { toast, reload } = useApp();
  const [rows, setRows] = useState([]);
  const [emps, setEmps] = useState([]);
  useEffect(() => {
    api.get("/admin/teams").then(setRows).catch((e) => toast(e.message));
    api.get("/employees").then(setEmps);
  }, [toast]);
  const save = async (t, patch) => {
    try {
      const r = await api.put(`/admin/teams/${encodeURIComponent(t.name)}`, patch);
      setRows((x) => x.map((y) => (y.name === t.name ? r : y)));
      toast(`${t.name} saved`);
      reload();
    } catch (e) { toast(e.message); }
  };
  const name = (id) => (emps.find((e) => e.id === id) || {}).name || `#${id}`;
  return (
    <Card title="Teams" sub="Head = that team's analyst on a customer complaint">
      <div className="hint" style={{ marginBottom: 10 }}>
        When a PM picks a team, its head is set as the analyst (with several heads the PM chooses one).
        No head → the PM picks from the team's Team Leads / Managers. Hidden teams are not offered.
      </div>
      <table>
        <thead><tr><th>Team</th><th>Heads (analysts)</th><th style={{ width: 120 }}>Offered</th></tr></thead>
        <tbody>{rows.map((t) => (
          <tr key={t.name}>
            <td><b>{t.name}</b><div className="hint">{t.manager ? `Managers: ${t.manager}` : ""}</div></td>
            <td>
              <div className="chips" style={{ marginBottom: 6 }}>
                {t.head_ids.map((id) => <span key={id}>{name(id)}<i onClick={() => save(t, { head_ids: t.head_ids.filter((x) => x !== id) })}>×</i></span>)}
                {!t.head_ids.length && <span className="hint">— none (TLs / managers) —</span>}
              </div>
              <select className="inline-input" value="" onChange={(e) => e.target.value && save(t, { head_ids: [...t.head_ids, +e.target.value] })}>
                <option value="">+ add head from {t.name}</option>
                {emps.filter((e) => e.team === t.name && !t.head_ids.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name} — {e.role}</option>)}
              </select>
            </td>
            <td><label className="check"><input type="checkbox" checked={!t.hidden} onChange={(e) => save(t, { hidden: !e.target.checked })} /> {t.hidden ? "Hidden" : "Shown"}</label></td>
          </tr>))}
        </tbody>
      </table>
    </Card>
  );
}
