const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api").replace(/\/$/, "");
const ACCESS = "mm_access";
const REFRESH = "mm_refresh";

export const tokens = {
  get access() { return sessionStorage.getItem(ACCESS); },
  get refresh() { return sessionStorage.getItem(REFRESH); },
  set(data) {
    sessionStorage.setItem(ACCESS, data.access);
    if (data.refresh) sessionStorage.setItem(REFRESH, data.refresh);
  },
  clear() { sessionStorage.removeItem(ACCESS); sessionStorage.removeItem(REFRESH); },
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function messageFrom(data, fallback) {
  if (typeof data === "string") return data;
  if (data?.detail) return typeof data.detail === "string" ? data.detail : fallback;
  if (data?.message) return data.message;
  if (data && typeof data === "object") {
    const values = Object.values(data).flat(Infinity);
    const string = values.find((item) => typeof item === "string");
    if (string) return string;
  }
  return fallback;
}

async function read(response) {
  if (response.status === 204) return null;
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; }
  catch { return null; }
}

let refreshPromise;
async function renew() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      if (!tokens.refresh) throw new ApiError("Please sign in again.", 401);
      const response = await fetch(BASE + "/token/refresh/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: tokens.refresh }),
      });
      const data = await read(response);
      if (!response.ok) throw new ApiError("Your session expired. Please sign in again.", 401);
      tokens.set(data);
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function api(path, options = {}) {
  const { method = "GET", body, auth = true } = options;
  const send = () => fetch(BASE + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(auth && tokens.access ? { Authorization: "Bearer " + tokens.access } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let response;
  try {
    response = await send();
    if (response.status === 401 && auth) {
      try { await renew(); }
      catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          tokens.clear();
          window.dispatchEvent(new Event("mm:expired"));
        }
        throw error;
      }
      response = await send();
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Unable to reach ZikraHub. Please check your connection and try again.", 0);
  }
  const data = await read(response);
  if (!response.ok) throw new ApiError(messageFrom(data, `Request failed (${response.status}).`), response.status);
  return data;
}
