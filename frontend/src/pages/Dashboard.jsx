import { useNavigate } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import { Bars, Card, Kpis, SevPill, SlaPill, StatusPill } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";
import { SEV_COLOR, STATUS_COLOR, allActions, avgDaysToClose, countBy, daysBetween, fmt } from "../utils";

const greet = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

/* Role-based to-do list: what THIS user should do next. */
function myWork(list, me, cmsLive) {
  const items = [];
  const open = list.filter((c) => c.is_open);
  const admin = me.role === "ADMIN"; // Admin: only tasks that are theirs by name (the Register shows everything)
  const raisedByMe = (c) => c.raised_by === me.name || c.job_pm === me.name;
  if (me.canAssignAnalyst)
    open.filter((c) => c.teams.some((t) => !t.analyst) && (!admin || raisedByMe(c))).forEach((c) =>
      items.push({ c, tab: "details", tag: "Assign analyst", cls: "warn", text: `${c.publisher_name} · ${c.description}` }));
  if (me.role === "TM" || me.role === "ADMIN")
    open.filter((c) => c.teams.length && !c.employees.length &&
      (!cmsLive || (c.team_manager_ids || []).includes(me.id)))
      .forEach((c) => items.push({ c, tab: "rca", tag: "Add employees", cls: "warn", text: `${c.teams.map((t) => t.name).join(" + ")} · ${c.description}` }));
  if (me.canIntake)
    open.filter((c) => !c.teams.length && (!admin || raisedByMe(c)))
      .forEach((c) => items.push({ c, tab: "details", tag: "Pick team", cls: "warn", text: c.description }));
  // QA work: QA/Admin on every complaint, or the analyst assigned to that complaint
  const mine = (c) => (me.canQA && !admin) || (c.analysts || []).includes(me.name);
  {
    const qaOpen = open.filter(mine);
    qaOpen.filter((c) => ["Open", "Investigating", "Reopened"].includes(c.status) && (!c.root_cause || !c.root_cause_category))
      .forEach((c) => items.push({ c, tab: "rca", tag: "Root cause due", cls: "info", text: c.description }));
    qaOpen.filter((c) => c.status === "Investigating" && c.root_cause && c.root_cause_category)
      .forEach((c) => items.push({ c, tab: "rca", tag: "Move to CAPA", cls: "info", text: c.description }));
    qaOpen.filter((c) => c.status === "CAPA Pending" && c.actions.length && c.actions.every((a) => a.done))
      .forEach((c) => items.push({ c, tab: "capa", tag: "Ready to resolve", cls: "ok", text: "All actions done" }));
    allActions(qaOpen).filter((a) => a.done && !a.verified)
      .forEach((a) => items.push({ c: a.c, tab: "capa", tag: "Verify action", cls: "info", text: a.text }));
  }
  allActions(open).filter((a) => !a.done && a.owner === me.name)
    .forEach((a) => items.push({ c: a.c, tab: "capa", tag: a.state === "Overdue" ? "My action overdue" : "My action",
      cls: a.state === "Overdue" ? "bad" : "neutral", text: `${a.text} · due ${fmt(a.due)}` }));
  // most urgent first: overdue SLA, then oldest
  const rank = { Overdue: 0, "At Risk": 1 };
  return items.sort((a, b) => (rank[a.c.sla.state] ?? 2) - (rank[b.c.sla.state] ?? 2) || a.c.received_date.localeCompare(b.c.received_date));
}

export default function Dashboard() {
  const { complaints: list, setOpenId, me, masters } = useApp();
  const nav = useNavigate();
  const go = (qs) => () => nav(`/register?${qs}`);
  const open = list.filter((c) => c.is_open);
  const lateList = open.filter((c) => c.sla.state === "Overdue").sort((a, b) => b.sla.overdueDays - a.sla.overdueDays);
  const overdue = allActions(list).filter((a) => a.state === "Overdue");
  // one row per complaint: all of its to-dos shown as tags on that row
  const work = Object.values(myWork(list, me, masters.cmsMode === "live").reduce((o, w) => {
    const g = o[w.c.id] || (o[w.c.id] = { c: w.c, tab: w.tab, tags: [] });
    if (!g.tags.some((t) => t.tag === w.tag)) g.tags.push(w);
    return o;
  }, {}));

  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push([key, d.toLocaleString("en", { month: "short" }), list.filter((c) => c.received_date.startsWith(key)).length]);
  }
  const mx = Math.max(1, ...months.map((m) => m[2]));
  const thisMonth = months[5][2], lastMonth = months[4][2];

  return (
    <>
      <div className="hello hero">
        <div>
          <div className="hero-date">● {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).toUpperCase()}</div>
          <h2>{greet()}, {me.name.split(" ")[0]}</h2>
          <p>{me.roleLabel} · showing {me.scope}. You have <b>{work.length}</b> item{work.length === 1 ? "" : "s"} in your queue.</p>
        </div>
        <div className="hero-right">
          <div className="hero-label">MY QUEUE</div>
          <div className="hero-num">{work.length}</div>
          {me.canIntake && <button className="btn btn-hero" onClick={() => nav("/new")}><Icon name="plus" size={15} /> Raise customer complaint</button>}
        </div>
      </div>

      <Kpis items={[
        ["Total", list.length, null, `${thisMonth} this month · ${lastMonth} last`, go("")],
        ["Open", open.length, "var(--warning)", "not yet resolved", go("view=active")],
        ["Resolved", list.filter((c) => c.status === "Resolved").length, "var(--success)", null, go("view=resolved")],
        ["High Severity", open.filter((c) => c.severity === "High").length, "var(--danger)", "open", go("severity=High&view=active")],
        ["Avg Days to Close", avgDaysToClose(list), "var(--info)", "resolved"],
        ["Overdue", lateList.length, "var(--danger)", `past ${masters.sla?.High ?? 3}-day SLA`, go("view=sla")],
        ["Overdue CAPA", overdue.length, "var(--purple)", "actions", go("view=capa")],
      ]} />

      {lateList.length > 0 && (
        <Card title={`Overdue — ${lateList.length} customer complaint${lateList.length > 1 ? "s" : ""} not closed in time`} sub="received date + SLA days passed and still open, most overdue first">
          <table className="table-plain overdue-table"><tbody>
            {lateList.map((c) => (
              <tr key={c.id} className="click" onClick={() => setOpenId(c.id)}>
                <td><b>{c.cc_no}</b><br /><span className="hint">received {fmt(c.received_date)} · due {fmt(c.sla.targetDate)}</span></td>
                <td>{c.publisher_name} · <code>{c.job_number}</code><div className="clip hint">{c.description}</div></td>
                <td>{c.teams.map((t) => <div key={t.id}><b>{t.name.replace(/ Team$/, "")}</b> <span className="hint">· {t.analyst || t.manager || "no analyst"}</span></div>)}</td>
                <td><StatusPill s={c.status} /></td>
                <td style={{ textAlign: "right" }}><span className="pill bad">{c.sla.overdueDays} day{c.sla.overdueDays === 1 ? "" : "s"} overdue</span></td>
              </tr>))}
          </tbody></table>
        </Card>
      )}

      <div className={work.length ? "g3" : ""}>
        {work.length > 0 && <Card title="My Work" sub="what needs you next, most urgent first">
          {work.length ? (
            <div className="worklist">
              {work.slice(0, 8).map((w) => (
                <div key={w.c.id} className="work-item" onClick={() => setOpenId({ id: w.c.id, tab: w.tab })}>
                  <div className="work-tags">{w.tags.map((t) => <span key={t.tag} className={`pill ${t.cls}`}>{t.tag}</span>)}</div>
                  <div className="work-main">
                    <div><b>{w.c.cc_no}</b> <span className="hint">· {w.c.job_number} · {daysBetween(w.c.received_date)}d old</span></div>
                    <div className="clip hint">{w.c.publisher_name}{w.c.teams?.length ? ` · ${w.c.teams.map((t) => t.name.replace(/ Team$/, "")).join(", ")}` : ""}</div>
                  </div>
                  <SlaPill s={w.c.sla.state} />
                  <Icon name="arrow" size={14} className="muted" />
                </div>
              ))}
              {work.length > 8 && <div className="hint" style={{ padding: "8px 4px" }}>+ {work.length - 8} more</div>}
            </div>
          ) : null}
        </Card>}
        {work.length > 0 ? (
          <Card title="By Severity">
            <Bars data={countBy(list, (c) => c.severity)} color={(k) => SEV_COLOR[k]} />
            <h3 style={{ marginTop: 18 }}>By Status</h3>
            <Bars data={countBy(list, (c) => c.status)} color={(k) => STATUS_COLOR[k]} />
          </Card>
        ) : (
          <div className="g2">
            <Card title="By Severity"><Bars data={countBy(list, (c) => c.severity)} color={(k) => SEV_COLOR[k]} /></Card>
            <Card title="By Status"><Bars data={countBy(list, (c) => c.status)} color={(k) => STATUS_COLOR[k]} /></Card>
          </div>
        )}
      </div>

      <div className="g2">
        <Card title="Customer Complaints per Month" sub="last 6 months">
          <div className="cols">{months.map(([k, , n]) => <div className="c" key={k}><b>{n}</b><div style={{ height: (n / mx) * 130 }} /></div>)}</div>
          <div className="xl">{months.map(([k, l]) => <span key={k}>{l}</span>)}</div>
        </Card>
        <Card title="Recent Customer Complaints" right={<button className="btn btn-sm btn-secondary" onClick={() => nav("/register")}>View all</button>}>
          <table className="table-plain"><tbody>
            {list.slice(0, 5).map((c) => (
              <tr key={c.id} className="click" onClick={() => setOpenId(c.id)}>
                <td><b>{c.cc_no}</b><br /><span className="hint">{fmt(c.received_date)}</span></td>
                <td>{c.publisher_name} · <code>{c.job_number}</code><div className="clip hint">{c.description}</div></td>
                <td style={{ textAlign: "right" }}><SevPill s={c.severity} /><br /><StatusPill s={c.status} /></td>
              </tr>))}
            {!list.length && <tr><td className="empty">No customer complaints yet</td></tr>}
          </tbody></table>
        </Card>
      </div>
    </>
  );
}
