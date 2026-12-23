import { useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { INKFLOW_URL } from "./api";
import ComplaintDrawer from "./components/ComplaintDrawer.jsx";
import Icon from "./components/Icon.jsx";
import { useApp } from "./context/AppContext.jsx";
import Admin from "./pages/Admin.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import NewComplaint from "./pages/NewComplaint.jsx";
import Notifications, { buildNotifications } from "./pages/Notifications.jsx";
import Register from "./pages/Register.jsx";
import Reports from "./pages/Reports.jsx";

// [path, label, icon, subtitle, visible(me)]
const SECTIONS = [
  ["Overview", [
    ["/", "Dashboard", "dashboard", "Your quality overview and work queue"],
  ]],
  ["Complaints", [
    ["/register", "Complaint Register", "list", "Every client complaint you can access"],
    ["/new", "New Complaint", "plus", "Log client feedback against a job", (me) => me.canIntake],
  ]],
  ["Quality", [
    ["/reports", "Reports & Analytics", "chart", "Trends, root causes and publisher scorecard"],
  ]],
  ["System", [
    ["/notifications", "Notifications", "bell", "Alerts that need your attention", () => false], // opened from the bell in the top bar
    ["/admin", "Administration", "settings", "Masters, SLA rules, users and data sources", (me) => me.role === "ADMIN"],
  ]],
];
const ALL = SECTIONS.flatMap(([, items]) => items);
const initials = (n = "") => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function App() {
  const { me, masters, complaints, logout, toastMsg, error } = useApp();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [q, setQ] = useState("");

  if (!me) {
    return (
      <div className="gate">
        <div className="gate-card">
          <div className="brand-mark"><Icon name="shield" size={22} /></div>
          <h2>Quality Hub</h2>
          {error ? (
            <>
              <p>{error}</p>
              <a className="btn btn-primary" href={INKFLOW_URL}>Go to Ninja Inkflow <Icon name="arrow" size={14} /></a>
            </>
          ) : <p>Signing you in via Ninja Inkflow…</p>}
        </div>
      </div>
    );
  }

  const page = ALL.find(([p]) => p === pathname) || ALL[0];
  const notifCount = buildNotifications(complaints, me).length;
  const badges = {
    "/register": complaints.filter((c) => c.is_open && c.sla.state === "Overdue").length,
  };
  const search = (e) => {
    e.preventDefault();
    nav(`/register?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <>
      <aside className="sidebar">
        <div className="brand-logo"><img src="/s4c-logo.png" alt="S4Carlisle" /></div>
        <div className="brand">
          <div className="brand-mark"><Icon name="shield" size={18} /></div>
          <div>
            <div className="brand-name">Quality Hub</div>
            <div className="brand-sub">S4Carlisle · QMS</div>
          </div>
        </div>
        <nav className="nav">
          {SECTIONS.map(([section, items]) => {
            const visible = items.filter((i) => !i[4] || i[4](me));
            if (!visible.length) return null;
            return (
              <div key={section} className="nav-section">
                <div className="nav-heading">{section}</div>
                {visible.map(([path, label, icon]) => (
                  <NavLink key={path} to={path} end className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                    <span className="nav-left"><Icon name={icon} size={17} />{label}</span>
                    {badges[path] > 0 && <span className="badge-count">{badges[path]}</span>}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="user-card">
          <div className="avatar">{initials(me.name)}</div>
          <div className="user-meta">
            <div className="user-name" title={me.name}>{me.name}</div>
            <div className="user-role">{me.roleLabel}</div>
          </div>
          <button className="icon-btn" title="Sign out" onClick={logout}><Icon name="logout" size={16} /></button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <h1>{page[1]}</h1>
            <div className="page-sub">{page[3]}</div>
          </div>
          <div className="top-actions">
            <form className="top-search" onSubmit={search}>
              <Icon name="search" size={15} />
              <input placeholder="Search CC No, job, description…" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <button className="icon-btn bell" title="Notifications" onClick={() => nav("/notifications")}>
              <Icon name="bell" size={18} />{notifCount > 0 && <span className="dot">{notifCount}</span>}
            </button>
            {me.role === "ADMIN" && <span className={`db-pill ${masters?.cmsMode === "live" ? "" : "demo"}`}>
              ● cms_db {masters?.cmsMode === "live" ? "connected" : "demo data"}
            </span>}
          </div>
        </header>
        <main className="content">
          {error && <div className="err-banner">{error}</div>}
          {masters && (
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/register" element={<Register />} />
              <Route path="/new" element={<NewComplaint />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          )}
        </main>
      </div>

      {masters && <ComplaintDrawer />}
      <div className={`toast ${toastMsg ? "show" : ""}`}>{toastMsg}</div>
    </>
  );
}
