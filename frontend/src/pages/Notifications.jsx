import { Card } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";
import { allActions, daysBetween, fmt } from "../utils";

/* Derived from live data for now. Phase 2: a notifications table + email job. */
export function buildNotifications(list, me) {
  const n = [];
  list.filter((c) => c.is_open && c.sla.state === "Overdue").forEach((c) =>
    n.push({ id: c.id, ic: "🔴", cls: "bad", t: `SLA overdue: ${c.cc_no} (${c.severity}) — ${c.publisher_name}`, at: fmt(c.sla.targetDate) }));
  allActions(list).filter((a) => a.state === "Overdue" && (me.canQA || a.owner === me.name)).forEach((a) =>
    n.push({ id: a.c.id, ic: "⏰", cls: "warn", t: `CAPA overdue: "${a.text}" owned by ${a.owner}`, at: fmt(a.due) }));
  list.filter((c) => c.status === "Reopened").forEach((c) =>
    n.push({ id: c.id, ic: "🔁", cls: "bad", t: `${c.cc_no} was reopened (${c.job_number})`, at: c.updated_at }));
  list.filter((c) => c.status === "Open" && c.teams.some((t) => !t.analyst) && me.canAssignAnalyst).forEach((c) =>
    n.push({ id: c.id, ic: "👤", cls: "warn", t: `${c.cc_no} has a team with no analyst`, at: fmt(c.received_date) }));
  list.filter((c) => daysBetween(c.received_date) <= 7 && c.status === "Open").forEach((c) =>
    n.push({ id: c.id, ic: "🆕", cls: "ok", t: `New customer complaint ${c.cc_no} for ${c.job_number}`, at: fmt(c.received_date) }));
  return n;
}

export default function Notifications() {
  const { complaints, me, setOpenId } = useApp();
  const list = buildNotifications(complaints, me);
  return (
    <Card>
      {list.length ? list.map((x, i) => (
        <div key={i} className="notif unread" onClick={() => setOpenId(x.id)}>
          <div className={`ic pill ${x.cls}`}>{x.ic}</div>
          <div style={{ flex: 1 }}><b>{x.t}</b><br /><small>{x.at}</small></div>
        </div>)) : <div className="empty">No notifications 🎉</div>}
      <div className="hint" style={{ marginTop: 14 }}>
        Phase 2 email alerts: new complaint → analyst · SLA at risk/overdue → PM & QA head · CAPA overdue → owner · status change → PM
      </div>
    </Card>
  );
}
