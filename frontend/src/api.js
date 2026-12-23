// All calls go to /api (Vite proxy in dev, nginx in prod).
const BASE = "/api";
const KEY = "qh_token";

// Where users sign in (QMS card -> Enter Hub). Override with VITE_INKFLOW_URL at build time.
export const INKFLOW_URL = import.meta.env.VITE_INKFLOW_URL || "http://10.1.6.72:8085/portal";

export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

const authHeaders = () => {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

async function request(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/auth/")) {
    setToken(null);
    window.dispatchEvent(new CustomEvent("qh:logout", { detail: data.error }));
  }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const api = {
  get: (p) => request("GET", p),
  post: (p, b) => request("POST", p, b ?? {}),
  put: (p, b) => request("PUT", p, b ?? {}),
  del: (p) => request("DELETE", p),
};

// ---- Attachments ----
export const MAX_FILE_MB = 20;

export async function uploadFiles(cid, files) {
  const form = new FormData();
  [...files].forEach((f) => form.append("files", f));
  const res = await fetch(`${BASE}/complaints/${cid}/attachments`, { method: "POST", headers: authHeaders(), body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || (res.status === 413 ? `Files are too large (max ${MAX_FILE_MB} MB per upload)` : res.statusText));
  return data;
}

export async function downloadFile(cid, a) {
  const res = await fetch(`${BASE}/complaints/${cid}/attachments/${a.id}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Download failed");
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = a.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function downloadCsv(query = "") {
  const res = await fetch(`${BASE}/complaints/export${query}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Export failed");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "quality_hub_register.csv";
  a.click();
  URL.revokeObjectURL(url);
}
