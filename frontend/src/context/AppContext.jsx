import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { INKFLOW_URL, api, getToken, setToken } from "../api";

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const SSO_KEYS = ["uid", "user", "email", "name", "role", "ts", "sig"];

export function AppProvider({ children }) {
  const [users, setUsers] = useState([]);
  const [me, setMe] = useState(null);
  const [masters, setMasters] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [openId, setOpenId] = useState(null); // complaint drawer
  const [toastMsg, setToastMsg] = useState("");
  const [error, setError] = useState("");

  const toast = useCallback((m) => {
    setToastMsg(m);
    clearTimeout(window.__qhToast);
    window.__qhToast = setTimeout(() => setToastMsg(""), 2600);
  }, []);

  const reload = useCallback(async () => {
    setComplaints(await api.get("/complaints"));
  }, []);

  // Load everything for the signed-in user (token already stored)
  const loadSession = useCallback(async () => {
    try {
      const [m, ms, list, us] = await Promise.all([api.get("/me"), api.get("/masters"), api.get("/complaints"), api.get("/users")]);
      setMe(m); setMasters(ms); setComplaints(list); setUsers(us); setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setMe(null); setComplaints([]); setOpenId(null);
    window.location.href = INKFLOW_URL;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const onLogout = (e) => { setMe(null); setError(e.detail || "Session ended. Please open Quality Hub from Ninja Inkflow."); };
    window.addEventListener("qh:logout", onLogout);

    if (params.get("uid")) {
      // Arrived from Ninja Inkflow -> exchange the details for our session token
      const qs = new URLSearchParams(SSO_KEYS.filter((k) => params.get(k)).map((k) => [k, params.get(k)]));
      window.history.replaceState({}, "", window.location.pathname); // hide user details from the address bar
      setToken(null);
      api.get(`/auth/sso?${qs}`)
        .then((r) => { setToken(r.token); return loadSession(); })
        .catch((e) => setError(e.message || "Sign-in from Ninja Inkflow failed"));
    } else if (getToken()) {
      loadSession();
    } else {
      setError("Please open Quality Hub from Ninja Inkflow (Operations & Services → QMS).");
    }
    return () => window.removeEventListener("qh:logout", onLogout);
  }, [loadSession]);

  const upsert = useCallback((c) => {
    setComplaints((list) => (list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list]));
  }, []);

  return (
    <Ctx.Provider value={{ users, me, masters, complaints, reload, upsert, logout, openId, setOpenId, toast, toastMsg, error }}>
      {children}
    </Ctx.Provider>
  );
}
