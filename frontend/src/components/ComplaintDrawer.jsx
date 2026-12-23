import { useEffect, useState } from "react";
import { MAX_FILE_MB, api, downloadFile, fileSize, uploadFiles } from "../api";
import { useApp } from "../context/AppContext.jsx";
import { fmt } from "../utils";
import Icon from "./Icon.jsx";
import SearchSelect from "./SearchSelect.jsx";
import TeamPicker, { stagesForTeams } from "./TeamPicker.jsx";
import { CapaPill, SevPill, SlaPill, StatusPill, TypePill } from "./ui.jsx";

const splitCats = (v) => (v || "").split(",").map((x) => x.trim()).filter(Boolean);
const FLOW = ["Open", "Investigating", "CAPA Pending", "Resolved"];
const CLOSED = ["Resolved", "Rejected"];

function nextStep(c) {
  const done = c.actions.filter((a) => a.done).length;
  const an = (c.analysts || []).join(" / ");
  switch (c.status) {
    case "Open": return an ? `${an} (analyst) to start the investigation.` : `${c.raised_by} (PM) to assign an analyst.`;
    case "Investigating": return c.root_cause && c.root_cause_category
      ? `Root cause recorded — ${an || "QA"} to move it to CAPA Pending.` : `${an || "QA"} to record the root cause.`;
    case "CAPA Pending": return !c.actions.length ? `${an || "QA"} (analyst) to add corrective / preventive actions.`
      : done < c.actions.length ? `Action owners to complete actions (${done} of ${c.actions.length} done).`
      : `All actions done — ${an || "QA"} to verify and resolve.`;
    case "Reopened": return `Client raised it again — ${an || "QA"} to re-investigate.`;
    case "Resolved": return `Closed on ${fmt(c.closure_date)}. Reopen if the client reports it again.`;
    default: return "Rejected — no further action.";
  }
}

function slaText(s, open) {
  if (!open) return `${s.elapsed} days to close (target ${s.targetDays})`;
  const left = s.targetDays - s.elapsed;
  return left >= 0 ? `${left} day${left === 1 ? "" : "s"} left · due ${fmt(s.targetDate)}` : `${-left} day${left === -1 ? "" : "s"} overdue`;
}

export default function ComplaintDrawer() {
  const { openId, setOpenId, me, masters, upsert, toast, reload } = useApp();
  const [c, setC] = useState(null);
  const [tab, setTab] = useState("details");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!openId) return setC(null);
    setTab(typeof openId === "object" ? openId.tab : "details");
    setErr("");
    api.get(`/complaints/${typeof openId === "object" ? openId.id : openId}`).then(setC).catch((e) => toast(e.message));
  }, [openId, toast]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setOpenId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpenId]);

  // run an API call that returns the updated complaint
  // okMsg may be a function of the updated complaint; nextTab(updated) may return a tab to open
  const act = async (fn, okMsg, gotoTab, nextTab) => {
    try {
      const updated = await fn();
      setC(updated);
      upsert(updated);
      setErr("");
      const msg = typeof okMsg === "function" ? okMsg(updated) : okMsg;
      msg && toast(msg);
      const t = nextTab && nextTab(updated);
      t && setTab(t);
    } catch (e) {
      setErr(e.message);
      gotoTab && setTab(gotoTab);
    }
  };

  const open = !!openId && !!c;
  const close = () => { setOpenId(null); reload(); };

  if (!open) return <div className="drawer" />;

  // forward moves happen automatically (Save Analysis -> CAPA Pending, last action verified -> Resolved);
  // only the decisions stay as buttons: Rejected and Reopened
  const ci = FLOW.indexOf(c.status);
  const tabs = [["details", "Details"], ["job", "Job Info (cms_db)"], ["rca", "Root Cause"],
    ["capa", `CAPA (${c.actions.length})`], ["comments", `Comments (${c.comments.length})`],
    ["files", `Files (${(c.attachments || []).length})`], ["history", "History"]];


  return (
    <>
      <div className="overlay show" onClick={close} />
      <div className="drawer open">
        <div className="drawer-head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>
                {c.cc_no} <StatusPill s={c.status} /> <SevPill s={c.severity} />{" "}
                {c.is_repeat && <span className="pill bad">Repeat</span>}
              </div>
              <div className="hint" style={{ fontSize: 13, marginTop: 4 }}>
                {c.publisher_name} · <code>{c.job_number}</code>{c.production_stage ? ` · ${c.production_stage}` : ""} · SLA <SlaPill s={c.sla.state} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="icon-btn" title="Print complaint report" onClick={() => window.print()}><Icon name="printer" size={16} /></button>
              <button className="icon-btn" title="Close (Esc)" onClick={close}><Icon name="x" size={16} /></button>
            </div>
          </div>
          <div className="flow">
            {FLOW.map((f, i) => <span key={f} className={ci > i ? "done" : ci === i ? "cur" : ""}>{f}</span>)}
            {["Reopened", "Rejected"].includes(c.status) && <span className="cur">{c.status}</span>}
          </div>
          <div className={`next-step ${c.sla.state === "Overdue" ? "bad" : ""}`}>
            <div><b>Next step:</b> {nextStep(c)}</div>
            <div className="sla-left"><Icon name="clock" size={14} /> {slaText(c.sla, c.is_open)}</div>
          </div>
          {/* no status buttons: Save Analysis -> CAPA Pending, last action verified -> Resolved */}
          {err && <div className="err">{err}</div>}
          <div className="tabs">
            {tabs.map(([k, l]) => <div key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</div>)}
          </div>
        </div>
        <div className="drawer-body">
          {tab === "details" && <DetailsTab c={c} act={act} />}
          {tab === "job" && <JobTab c={c} />}
          {tab === "rca" && <RcaTab c={c} act={act} />}
          {tab === "capa" && <CapaTab c={c} act={act} />}
          {tab === "comments" && <CommentsTab c={c} act={act} />}
          {tab === "files" && <FilesTab c={c} act={act} />}
          <PrintReport c={c} />
          {tab === "history" && (
            <div className="timeline">
              {[...c.history].reverse().map((h, i) => <div key={i}>{h.text}<small>{h.by} · {h.at}</small></div>)}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function LockNote({ editable, who }) {
  const { me } = useApp();
  if (!editable) return null; // read-only: no banner, the fields simply show as text
  return (
    <div className="note" style={{ marginBottom: 14 }}>
      {editable ? <>✏️ You (<b>{me.name}</b> · {me.roleLabel}) can edit — filled by <b>{who}</b>.</>
        : <>🔒 Read-only for {me.roleLabel}. Filled by <b>{who}</b>.</>}
    </div>
  );
}

function DetailsTab({ c, act }) {
  const { masters } = useApp();
  const [teams, setTeams] = useState([]);
  const [f, setF] = useState({});
  const key = (ts) => JSON.stringify(ts.map((t) => [String(t.id), t.analyst || ""]));
  useEffect(() => {
    setF({ received_date: c.received_date, received_via: c.received_via, production_stage: c.production_stage,
      chapter: c.chapter || "", client_contact: c.client_contact || "", severity: c.severity, description: c.description,
      teams: c.teams.map((t) => ({ id: t.id, analyst: t.analyst || "" })) });
  }, [c]);
  // offered teams + any (now hidden) team already on this complaint
  useEffect(() => {
    api.get("/teams?all=1").then((all) => setTeams(all.filter((t) => !t.hidden || c.teams.some((x) => String(x.id) === String(t.id)))));
  }, [c.teams]);

  const ed = !!c.canEditDetails; // only the PM who raised it / job PM, or Admin
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chosen = (f.teams || []).map((v) => teams.find((t) => String(t.id) === String(v.id))).filter(Boolean);
  const [own, other] = stagesForTeams(masters, chosen.map((t) => t.name));
  const stageOpts = [...new Set([c.production_stage, ...own, ...other])];
  const teamsChanged = f.teams && key(f.teams) !== key(c.teams);

  const save = () => {
    const body = { ...f };
    if (!teamsChanged) delete body.teams;
    act(() => api.put(`/complaints/${c.id}/details`, body), teamsChanged ? "Teams / analysts updated" : "Details saved");
  };

  if (!f.severity) return null;
  return (
    <>
      <LockNote editable={ed} who={`the PM (${c.raised_by}) / Admin`} />
      <div className="kv">
        <b>Received</b>
        <span>{ed ? <>
          <input type="date" className="inline-input" value={f.received_date} onChange={set("received_date")} />{" "}
          <select className="inline-input" value={f.received_via} onChange={set("received_via")}>{masters.receivedVia.map((v) => <option key={v}>{v}</option>)}</select>
        </> : `${fmt(c.received_date)} via ${c.received_via}`}</span>
        <b>Publisher</b><span>{c.publisher_name}</span>
        <b>Job Number</b><span><code>{c.job_number}</code></span>
        <b>Responsible Teams</b>
        <span>{ed ? <TeamPicker teams={teams} value={f.teams} onChange={(v) => setF({ ...f, teams: v })} /> : (
          c.teams.length ? <div className="team-list">{c.teams.map((t) => (
            <div key={t.id}><b>{t.name}</b> <span className="hint">analyst:</span> {t.analyst || <span className="hint">not assigned</span>}</div>))}</div> : "—")}
        </span>
        {"client_contact" in c && <>
        <b>Client Contact</b>
        <span>{ed ? <input className="inline-input" style={{ width: "100%" }} maxLength={200} value={f.client_contact} onChange={set("client_contact")} /> : c.client_contact || "—"}</span>
        </>}
        <b>Severity</b>
        <span>{ed ? <select className="inline-input" value={f.severity} onChange={set("severity")}>{masters.severities.map((v) => <option key={v}>{v}</option>)}</select> : <SevPill s={c.severity} />}
          {" "}<span className="hint">(SLA {c.sla.targetDays} days, target {fmt(c.sla.targetDate)})</span></span>
        <b>Description</b>
        <span>{ed ? <textarea rows={3} style={{ width: "100%" }} value={f.description} onChange={set("description")} /> : c.description}</span>
        <b>Employees</b>
        <span>{c.employees.join(", ") || "—"}
          {!c.employees.length && c.is_open && <div className="hint">To be added by each team's head on the Root Cause tab</div>}</span>
        <b>Raised by</b><span>{c.raised_by}</span>
        <b>Closure Date</b><span>{fmt(c.closure_date)} <span className="hint">(auto on Resolved)</span></span>
      </div>
      {ed && <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={save}>Save Details</button>}
    </>
  );
}

function JobTab({ c }) {
  const { complaints, setOpenId } = useApp();
  const [j, setJ] = useState(null);
  useEffect(() => { api.get(`/jobs/${c.job_id}`).then(setJ).catch(() => setJ({})); }, [c.job_id]);
  if (!j) return <div className="empty">Loading from cms_db…</div>;
  const others = complaints.filter((x) => x.job_id === c.job_id && x.id !== c.id);
  return (
    <>
      <div className="kv">
        <b>Job Number</b><span><code>{j.no}</code></span><b>Title</b><span>{j.title}</span>
        <b>Author</b><span>{j.author}</span><b>ISBN / ISSN</b><span>{j.isbn}</span>
        <b>Project Manager</b><span>{j.pm}</span><b>Current Stage</b><span>{j.stage}</span>
        <b>Pages</b><span>{j.pages}</span><b>Job Due</b><span>{fmt(j.due)}</span>
        <b>Complaints on job</b><span>{j.previousComplaints}</span>
      </div>
      <h3 style={{ marginTop: 20, fontSize: 14 }}>Other complaints on this job (that you can see)</h3>
      {others.length ? others.map((x) => (
        <div key={x.id} className="note" style={{ cursor: "pointer" }} onClick={() => setOpenId(x.id)}>
          <b>{x.cc_no}</b> <StatusPill s={x.status} /> — {x.description}
        </div>)) : <div className="hint">None</div>}
    </>
  );
}

/* Team manager picks the employees involved: the first step of the investigation. */
function EmployeesBox({ c, act }) {
  const [members, setMembers] = useState([]); // [{team, people:[...]}]
  const [sel, setSel] = useState(c.employees);
  useEffect(() => setSel(c.employees), [c]);
  const mine = c.editableTeams || [];
  const mineKey = mine.join("|");
  useEffect(() => {
    setMembers([]);
    Promise.all(mine.map((tid) => api.get(`/teams/${encodeURIComponent(tid)}/members`)
      .then((people) => ({ team: (c.teams.find((t) => String(t.id) === String(tid)) || {}).name || tid, people }))))
      .then(setMembers);
  }, [mineKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = sel.join("|") !== c.employees.join("|");
  const heads = c.teams.map((t) => `${t.name}${t.heads ? " · head: " + t.heads : ""}`).join("  |  ");
  return (
    <div className="emp-box">
      <div className="emp-head"><b>Employees involved</b><small>{heads || "No team selected yet"}</small></div>
      {mine.length > 0 ? (
        <>
          <SearchSelect placeholder={`Search ${members.map((m) => m.team).join(" / ")} member by name or role…`}
            groups={members.map((m) => ({ label: m.team, items: m.people.filter((p) => !sel.includes(p.name))
              .map((p) => ({ value: p.name, label: p.name, sub: p.role })) }))}
            onPick={(v) => !sel.includes(v) && setSel([...sel, v])} />
          <div className="chips" style={{ marginTop: 8 }}>
            {sel.map((x) => <span key={x}>{x}<i onClick={() => setSel(sel.filter((y) => y !== x))}>×</i></span>)}
            {!sel.length && <span className="hint">Pick who worked on this job.</span>}
          </div>
          {changed && <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }}
            onClick={() => act(() => api.put(`/complaints/${c.id}/details`, { employees: sel }), "Employees saved")}>Save Employees</button>}
        </>
      ) : (
        <div>{c.employees.join(", ") || <span className="hint">{c.teams.length ? "To be added by each team's head" : "—"}</span>}</div>
      )}
    </div>
  );
}

function RcaTab({ c, act }) {
  const { me, masters } = useApp();
  const ed = (me.canQA || (c.analysts || []).includes(me.name)) && !CLOSED.includes(c.status);
  const [f, setF] = useState({});
  useEffect(() => {
    const cats = splitCats(c.root_cause_category);
    const oth = cats.find((x) => x.startsWith("Other:"));
    setF({ root_cause_category: cats.map((x) => (x.startsWith("Other:") ? "Other" : x)),
      other: oth ? oth.slice(6).trim() : "", root_cause: c.root_cause || "",
      is_repeat: c.is_repeat, repeat_of: c.repeat_of || "" });
  }, [c]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const chips = [...masters.rootCauses, "Other"];
  const otherOn = (f.root_cause_category || []).includes("Other");
  const code = (f.repeat_of || "").trim().toUpperCase();
  const [chk, setChk] = useState(null); // null | "checking" | {exists,...}
  useEffect(() => {
    if (!code || code === c.cc_no.toUpperCase()) return setChk(null);
    setChk("checking");
    const t = setTimeout(() => api.get(`/complaints/check-code?code=${encodeURIComponent(code)}`)
      .then((r) => setChk(r)).catch(() => setChk(null)), 350);
    return () => clearTimeout(t);
  }, [code, c.cc_no]);
  const prev = chk && chk.exists ? chk : null;
  const prevBad = !code ? null : code === c.cc_no.toUpperCase() ? "This is the same complaint"
    : chk && chk !== "checking" && !chk.exists ? `${code} was not raised — no such QH complaint` : null;

  if (!ed) return (
    <>
      <EmployeesBox c={c} act={act} />
      <div className="kv">
        <b>Root Cause Category</b><span>{c.root_cause_category || "—"}</span>
        <b>Repeat Issue?</b><span>{c.is_repeat ? <><span className="pill bad">Yes</span>{c.repeat_of && <> of <b>{c.repeat_of}</b></>}</> : "No"}</span>
        <b>Root Cause Analysis</b><span>{c.root_cause || "—"}</span>
        <b>Analysed by</b><span>{(c.analysts || []).join(", ") || "—"}</span>
      </div>
    </>
  );
  const save = () => {
    if (otherOn && !f.other.trim()) return Promise.reject(new Error("Type the root cause for 'Other'"));
    if (f.is_repeat && !code) return Promise.reject(new Error("Enter the previous QH code for the repeat issue"));
    if (prevBad) return Promise.reject(new Error(prevBad));
    const cats = f.root_cause_category.filter((x) => x !== "Other");
    if (otherOn) cats.push(`Other: ${f.other.replace(/,/g, " ").trim()}`);
    return api.put(`/complaints/${c.id}/rca`, { root_cause_category: cats, root_cause: f.root_cause,
      is_repeat: f.is_repeat, repeat_of: f.is_repeat ? code : null });
  };
  return (
    <>
      <EmployeesBox c={c} act={act} />
      <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="form-group full"><label>Root Cause Category</label>
          <div className="cat-chips">
            {chips.map((r) => {
              const on = (f.root_cause_category || []).includes(r);
              return <button type="button" key={r} className={`team-chip ${on ? "on" : ""}`}
                onClick={() => setF({ ...f, root_cause_category: on ? f.root_cause_category.filter((x) => x !== r) : [...(f.root_cause_category || []), r] })}>
                <span className="tc-check">{on ? "✓" : "+"}</span>{r}</button>;
            })}
          </div>
          {otherOn && <input style={{ marginTop: 8 }} placeholder="Type the root cause category…" maxLength={120}
            value={f.other} onChange={set("other")} autoFocus />}
          <span className="hint">Select one or more.</span>
          {(() => {
            const old = splitCats(c.root_cause_category);
            const add = [...new Set((f.root_cause_category || []).filter((x) => !old.includes(x))
              .flatMap((x) => (masters.autoEmployees || {})[x] || []))].filter((n) => !c.employees.includes(n));
            return add.length > 0 && <span className="hint auto-add">⚡ On save, adds to Employees involved: <b>{add.join(", ")}</b></span>;
          })()}</div>
        <div className="form-group"><label>Repeat Issue?</label>
          <select value={f.is_repeat ? "1" : "0"} onChange={(e) => setF({ ...f, is_repeat: e.target.value === "1" })}>
            <option value="0">No</option><option value="1">Yes</option>
          </select></div>
        {f.is_repeat ? (
          <div className="form-group"><label>Previous QH code *</label>
            <input placeholder="e.g. S4C-QH-2026-0001" value={f.repeat_of} onChange={set("repeat_of")} />
            {prevBad ? <span className="hint" style={{ color: "var(--danger)" }}>{prevBad}</span>
              : prev ? <span className="hint" style={{ color: "var(--success)" }}>✓ {prev.cc_no} · {prev.publisher_name} · {prev.job_number} · {prev.status}</span>
              : code ? <span className="hint">Checking…</span> : null}</div>
        ) : <div />}
        <div className="form-group full"><label>Root Cause Analysis</label><textarea rows={4} value={f.root_cause} onChange={set("root_cause")} /></div>
      </div>
      <button className="btn btn-primary" style={{ marginTop: 12 }}
        onClick={() => act(save,
          (u) => (u.status !== c.status && u.status === "CAPA Pending" ? "Analysis saved — moved to CAPA Pending, add the actions" : "Analysis saved"),
          null, (u) => (u.status !== c.status && u.status === "CAPA Pending" ? "capa" : null))}>Save Analysis</button>
    </>
  );
}

export function CapaButton({ a, cid, i, onDone, analysts = [] }) {
  const { me } = useApp();
  if (!a.done)
    return (me.canQA || analysts.includes(me.name)) || a.owner === me.name
      ? <button className="btn btn-sm btn-secondary" onClick={() => onDone(api.post(`/complaints/${cid}/actions/${i}/done`), "Action marked done")}>Mark done</button>
      : <span className="hint">🔒 owner/QA</span>;
  if (!a.verified)
    return (me.canQA || analysts.includes(me.name))
      ? <button className="btn btn-sm btn-secondary" onClick={() => onDone(api.post(`/complaints/${cid}/actions/${i}/verify`),
        (u) => (u.status === "Resolved" ? "All actions verified — complaint Resolved ✔" : "Effectiveness verified"))}>Verify</button>
      : <span className="hint">Awaiting QA verify</span>;
  return null;
}

function CapaTab({ c, act }) {
  const { me } = useApp();
  const ed = (me.canQA || (c.analysts || []).includes(me.name)) && !CLOSED.includes(c.status);
  // owners = the people on this complaint: employees involved, the analyst, the team's managers
  const managers = (c.team_manager || "").split(",").map((x) => x.trim()).filter(Boolean);
  const groups = [["Employees involved", c.employees], ["Analysts", c.analysts || []], ["Team managers / heads", managers]];
  const seen = new Set();
  const ownerGroups = groups.map(([l, names]) => [l, names.filter((n) => !seen.has(n) && seen.add(n))]).filter(([, n]) => n.length);
  return (
    <>
      <div className="hint" style={{ marginBottom: 10 }}>The action owner marks their own action done · the analyst verifies effectiveness</div>
      <CapaSection c={c} act={act} ed={ed} ownerGroups={ownerGroups} type="Corrective" code="CA"
        title="Corrective Action (CA)" sub="Fix this complaint — correct what went wrong on this job" />
      <CapaSection c={c} act={act} ed={ed} ownerGroups={ownerGroups} type="Preventive" code="PA"
        title="Preventive Action (PA)" sub="Stop it happening again — process, checklist, training, tool" />
    </>
  );
}

function CapaSection({ c, act, ed, ownerGroups, type, code, title, sub }) {
  const blank = { type, text: "", owner: "", due: "" };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const rows = c.actions.map((a, i) => ({ a, i })).filter(({ a }) => a.type === type);
  return (
    <div className={`capa-sec capa-${code.toLowerCase()}`}>
      <div className="capa-sec-head"><span className="capa-code">{code}</span><div><b>{title}</b><small>{sub}</small></div>
        <span className="capa-count">{rows.length}</span></div>
      <table>
        <thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th><th /></tr></thead>
        <tbody>
          {rows.length ? rows.map(({ a, i }) => (
            <tr key={i}>
              <td>{a.text}</td><td>{a.owner}</td><td>{fmt(a.due)}</td>
              <td><CapaPill s={a.state} /> {a.verified && <span className="pill ok">✔ Verified</span>}</td>
              <td><CapaButton a={a} cid={c.id} i={i} analysts={c.analysts || []} onDone={(p, m) => act(() => p, m)} /></td>
            </tr>)) : <tr><td colSpan={5} className="empty">No {code} actions yet</td></tr>}
        </tbody>
      </table>
      {ed && (
        <div className="capa-add">
          <div className="form-grid">
            <div className="form-group full"><label>{code} action</label>
              <textarea rows={2} value={f.text} onChange={set("text")} placeholder={type === "Corrective" ? "e.g. Re-check chapter 4 and send corrected proofs" : "e.g. Add this check to the copy-editing checklist"} /></div>
            <div className="form-group"><label>Owner</label>
              <select value={f.owner} onChange={set("owner")}><option value="">-- Select --</option>
                {ownerGroups.map(([l, names]) => <optgroup key={l} label={l}>{names.map((n) => <option key={n}>{n}</option>)}</optgroup>)}</select>
              {!c.employees.length && <span className="hint">Add Employees involved on the Root Cause tab to pick them here.</span>}</div>
            <div className="form-group"><label>Due Date</label><input type="date" value={f.due} onChange={set("due")} /></div>
            <div className="form-group" style={{ alignSelf: "end" }}>
              <button className="btn btn-primary"
                onClick={() => act(async () => { const r = await api.post(`/complaints/${c.id}/actions`, f); setF(blank); return r; }, `${code} action added`)}>＋ Add {code}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function CommentsTab({ c, act }) {
  const [t, setT] = useState("");
  return (
    <>
      {c.comments.map((m, i) => <div key={i} className="note"><b>{m.by}</b> <small>{m.at}</small><div>{m.text}</div></div>)}
      <textarea rows={3} style={{ width: "100%", marginTop: 6 }} placeholder="Write a comment..." value={t} onChange={(e) => setT(e.target.value)} />
      <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }}
        onClick={() => t.trim() && act(async () => { const r = await api.post(`/complaints/${c.id}/comments`, { text: t }); setT(""); return r; })}>Post Comment</button>
    </>
  );
}

function FilesTab({ c, act }) {
  const { me } = useApp();
  const [busy, setBusy] = useState(false);
  const files = c.attachments || [];
  const pick = async (e) => {
    const chosen = [...e.target.files];
    e.target.value = "";
    if (!chosen.length) return;
    setBusy(true);
    await act(() => uploadFiles(c.id, chosen), `${chosen.length} file${chosen.length > 1 ? "s" : ""} attached`);
    setBusy(false);
  };
  return (
    <>
      {files.length === 0 && <div className="empty" style={{ padding: 20 }}><Icon name="inbox" size={22} />No files attached yet</div>}
      {files.map((a) => (
        <div key={a.id} className="file-row">
          <div className="file-main">
            <b>📎 {a.name}</b>
            <small>{fileSize(a.size)} · {a.by} · {a.at}</small>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => downloadFile(c.id, a).catch(() => {})}>Download</button>
          {(a.by === me.name || me.role === "ADMIN") && (
            <button className="btn btn-ghost btn-sm" title="Remove"
              onClick={() => window.confirm(`Remove ${a.name}?`) && act(() => api.del(`/complaints/${c.id}/attachments/${a.id}`), "File removed")}>Remove</button>)}
        </div>
      ))}
      <label className="btn btn-primary btn-sm" style={{ marginTop: 12, cursor: busy ? "wait" : "pointer" }}>
        {busy ? "Uploading…" : "+ Attach files"}
        <input type="file" multiple hidden disabled={busy} onChange={pick} />
      </label>
      <div className="hint" style={{ marginTop: 6 }}>Max {MAX_FILE_MB} MB per upload.</div>
    </>
  );
}

/* Full complaint report, only visible when printing (Ctrl+P / printer button). */
function PrintReport({ c }) {
  const Row = ({ k, v }) => <tr><th>{k}</th><td>{v || "—"}</td></tr>;
  return (
    <div className="print-only report">
      <h2>Client Complaint Report — {c.cc_no}</h2>
      <div className="hint">S4Carlisle Publishing Services · Quality Hub · printed {new Date().toLocaleString("en-GB")}</div>
      <h3>1. Complaint</h3>
      <table><tbody>
        <Row k="Received" v={`${fmt(c.received_date)} via ${c.received_via}`} /><Row k="Publisher" v={c.publisher_name} />{"client_contact" in c && <Row k="Client Contact" v={c.client_contact} />}
        <Row k="Job Number" v={c.job_number} />
        <Row k="Severity" v={`${c.severity} (SLA ${c.sla.targetDays} days)`} /><Row k="Description" v={c.description} />
        <Row k="Teams" v={c.teams.map((t) => `${t.name} (analyst: ${t.analyst || "—"})`).join("; ")} /><Row k="Employees" v={c.employees.join(", ")} /><Row k="Raised by" v={c.raised_by} />
        <Row k="Status" v={c.status} /><Row k="Closure Date" v={fmt(c.closure_date)} /><Row k="SLA" v={c.sla.state} />
      </tbody></table>
      <h3>2. Root Cause Analysis</h3>
      <table><tbody>
        <Row k="Category" v={c.root_cause_category} /><Row k="Root Cause" v={c.root_cause} />
        <Row k="Repeat Issue" v={c.is_repeat ? `Yes${c.repeat_of ? " — of " + c.repeat_of : ""}` : "No"} />
      </tbody></table>
      <h3>3. Corrective & Preventive Actions</h3>
      <table><thead><tr><th>Type</th><th>Action</th><th>Owner</th><th>Due</th><th>Done</th><th>Verified</th></tr></thead><tbody>
        {c.actions.length ? c.actions.map((a, i) => <tr key={i}><td>{a.type}</td><td>{a.text}</td><td>{a.owner}</td><td>{fmt(a.due)}</td><td>{fmt(a.done)}</td><td>{a.verified ? "Yes" : "No"}</td></tr>)
          : <tr><td colSpan={6}>No actions</td></tr>}
      </tbody></table>
      <h3>4. History</h3>
      <table><tbody>{c.history.map((h, i) => <tr key={i}><th>{h.at}</th><td>{h.text} — {h.by}</td></tr>)}</tbody></table>
      <div className="signoff"><div>Analysed by</div><div>Approved by (QA Head)</div></div>
    </div>
  );
}
