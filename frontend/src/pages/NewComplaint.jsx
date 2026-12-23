import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MAX_FILE_MB, api, fileSize, uploadFiles } from "../api";
import TeamPicker from "../components/TeamPicker.jsx";
import { useApp } from "../context/AppContext.jsx";
import { fmt } from "../utils";

const today = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ received_date: today(), received_via: "Email", publisher_id: "", job_id: "", production_stage: "",
  severity: "", chapter: "", description: "", teams: [], client_contact: "" });

export default function NewComplaint() {
  const { me, masters, upsert, setOpenId, toast } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState(blank());
  const [pubs, setPubs] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [job, setJob] = useState(null);
  const [teams, setTeams] = useState([]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState([]);

  useEffect(() => {
    api.get("/publishers").then(setPubs);
    api.get("/teams").then(setTeams);
  }, []);

  // ★ Publisher -> Job cascade (from cms_db)
  useEffect(() => {
    setJobs([]); setJob(null);
    const p = pubs.find((x) => String(x.id) === String(f.publisher_id));
    setF((x) => ({ ...x, client_contact: p ? (p.contact || "") : "" }));
    if (f.publisher_id) api.get(`/publishers/${f.publisher_id}/jobs`).then(setJobs);
  }, [f.publisher_id]);

  // ★ Job -> auto-fill job info + stage
  useEffect(() => {
    if (!f.job_id) return setJob(null);
    api.get(`/jobs/${f.job_id}`).then((j) => {
      setJob(j);
    });
  }, [f.job_id, masters.stages]);

  if (!me.canIntake)
    return <div className="card">🔒 Only a <b>PM</b> or <b>Admin</b> can raise a customer complaint. You are logged in as {me.roleLabel}.</div>;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pub = pubs.find((p) => String(p.id) === String(f.publisher_id));
  // chosen teams -> their stages (stage_master.team) + stages with no team
  const chosen = f.teams.map((v) => teams.find((t) => String(t.id) === String(v.id))).filter(Boolean);

  const submit = async () => {
    if (!f.teams.length) return setErr("Pick at least one Responsible Team");
    const noAnalyst = chosen.filter((t) => t.analystOptions.length > 1 && !f.teams.find((v) => String(v.id) === String(t.id)).analyst);
    if (noAnalyst.length) return setErr(`Choose the analyst for ${noAnalyst.map((t) => t.name).join(", ")}`);
    setSaving(true);
    try {
      let c = await api.post("/complaints", { ...f, publisher_id: +f.publisher_id, job_id: +f.job_id });
      let upErr = "";
      if (files.length) {
        try { c = await uploadFiles(c.id, files); } catch (e) { upErr = e.message; }
      }
      upsert(c);
      toast(upErr ? `${c.cc_no} raised, but the files were not uploaded: ${upErr}`
        : `${c.cc_no} raised${files.length ? ` with ${files.length} file${files.length > 1 ? "s" : ""}` : ""}${c.is_repeat ? " — flagged as repeat issue" : ""}`);
      setF(blank());
      setFiles([]);
      nav("/register");
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ maxWidth: 1180 }}>
      <h3>Raise Customer Complaint (PM Intake)</h3>
      <div className="form-grid">
        <div className="section-label">1. Job details</div>
        <div className="form-group"><label>CC No.</label><input readOnly value="Auto-generated on submit" /></div>
        <div className="form-group"><label>Publisher *</label>
          <select value={f.publisher_id} onChange={(e) => setF({ ...f, publisher_id: e.target.value, job_id: "" })}>
            <option value="">-- Select Publisher --</option>
            {pubs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div className="form-group"><label>Job Number *</label>
          <select value={f.job_id} onChange={set("job_id")} disabled={!f.publisher_id}>
            <option value="">{!f.publisher_id ? "-- Select Publisher First --" : jobs.length ? "-- Select Job --" : "No jobs for this publisher"}</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.no} — {j.title}</option>)}
          </select>
          {pub && pub.jobCount === 0
            ? <span className="hint" style={{ color: "var(--danger)" }}>{pub.name} has no projects in Ninja Inkflow yet. Create the project there first.</span>
            : <span className="hint">{pub ? `${jobs.length} job${jobs.length === 1 ? "" : "s"} for ${pub.name}` : "Only jobs of the selected publisher are shown."}</span>}</div>
        {job && (
          <div className="jobinfo">
            {[["Title", job.title], ["Author", job.author], ["ISBN / ISSN", job.isbn], ["Project Manager", job.pm],
              ["Current Stage", job.stage], ["Pages", job.pages], ["Job Due", fmt(job.due)]].map(([k, v]) => <div key={k}><b>{k}</b>{v}</div>)}
            <div><b>Previous Customer Complaints</b>{job.previousComplaints ? <span className="pill bad">{job.previousComplaints} on this job</span> : <span className="pill ok">None</span>}</div>
          </div>
        )}

        <div className="section-label">2. Responsible team</div>
        <div className="form-group full"><label>Responsible Team(s) *</label>
          <TeamPicker teams={teams} value={f.teams} onChange={(v) => setF({ ...f, teams: v })} /></div>

        <div className="section-label">3. Customer Complaint</div>
        <div className="form-group"><label>Received Date *</label><input type="date" value={f.received_date} readOnly min={f.received_date} max={f.received_date} title="Always today" />
          <span className="hint">Always today — the SLA starts from this date.</span></div>
        <div className="form-group"><label>Received Via</label>
          <select value={f.received_via} onChange={set("received_via")}>{masters.receivedVia.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div className="form-group"><label>Client Contact</label>
          <input placeholder="Who sent the feedback" value={f.client_contact} onChange={set("client_contact")} maxLength={200} />
          <span className="hint">Filled from the publisher; change it if someone else sent it.</span></div>
        <div className="form-group"><label>Severity *</label>
          <select value={f.severity} onChange={set("severity")}><option value="">-- Select --</option>{masters.severities.map((s) => <option key={s}>{s}</option>)}</select>
          {f.severity && <span className="hint">SLA: close within {masters.sla[f.severity]} days of the received date — by {fmt(new Date(new Date(f.received_date).getTime() + masters.sla[f.severity] * 864e5).toISOString().slice(0, 10))}</span>}</div>
        <div className="form-group"><label>Attachments</label>
          <input type="file" multiple onChange={(e) => { setFiles((x) => [...x, ...e.target.files]); e.target.value = ""; }} />
          <span className="hint">Client email, marked-up PDF, screenshots… max {MAX_FILE_MB} MB in total.</span></div>
        {files.length > 0 && (
          <div className="form-group full"><div className="file-list">
            {files.map((x, i) => (
              <span key={i} className="file-chip">📎 {x.name} <small>{fileSize(x.size)}</small>
                <i title="Remove" onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</i></span>))}
          </div></div>)}
        <div className="form-group full"><label>Complaint Description *</label>
          <textarea rows={4} placeholder="Paste the client feedback here..." value={f.description} onChange={set("description")} /></div>
      </div>
      {err && <div className="err">{err}</div>}
      <div style={{ marginTop: 18, display: "flex", gap: 10 }}>
        <button className="btn btn-primary" disabled={saving} onClick={submit}>{saving ? "Saving…" : "Submit Customer Complaint"}</button>
        <button className="btn btn-secondary" onClick={() => { setF(blank()); setErr(""); }}>Reset</button>
      </div>
    </div>
  );
}
