import type {
  BlocklistSource,
  BlocklistSourceInput,
  Device,
  DeviceInput,
  LoginResponse,
  PaginatedResponse,
  QueryLog,
  Rule,
  RuleInput,
  Settings,
  SettingsInput,
  StatsOverview,
  SystemInfo,
  TimelinePoint,
  TopClient,
  TopEntry,
  User,
} from "@mydns/shared";

const TOKEN_KEY = "mydns_token";

export const getToken = (): string | null => {
  return localStorage.getItem(TOKEN_KEY);
};

export const setToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const clearToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
};

const LOGIN_PATH = "/api/v1/auth/login";

const errorMessage = (body: unknown): string => {
  if (typeof body !== "object" || body === null || !("error" in body)) return "Erreur serveur";
  const { error } = body;
  if (typeof error === "string") return error;
  if (typeof error !== "object" || error === null) return "Erreur serveur";
  const { formErrors = [], fieldErrors = {} } = error as {
    formErrors?: string[];
    fieldErrors?: Record<string, string[]>;
  };
  const fields = Object.entries(fieldErrors).map(([name, list]) => `${name} : ${list.join(", ")}`);
  return [...formErrors, ...fields].join(" · ") || "Erreur serveur";
};

const send = async (path: string, options: RequestInit = {}): Promise<Response> => {
  const token = getToken();
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401 && path !== LOGIN_PATH) {
    clearToken();
    window.location.href = "/login";
    throw new Error("Non autorisé");
  }
  if (!res.ok) throw new Error(errorMessage(await res.json().catch(() => null)));
  return res;
};

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const res = await send(path, options);
  return res.json() as Promise<T>;
};

export const api = {
  login: (username: string, password: string) =>
    request<LoginResponse>(LOGIN_PATH, {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<User>("/api/v1/auth/me"),
  statsOverview: () => request<StatsOverview>("/api/v1/stats/overview"),
  statsTimeline: (period = "24h") =>
    request<TimelinePoint[]>(`/api/v1/stats/timeline?period=${period}`),
  topDomains: (limit = 20) => request<TopEntry[]>(`/api/v1/stats/top/domains?limit=${limit}`),
  topBlocked: (limit = 20) => request<TopEntry[]>(`/api/v1/stats/top/blocked?limit=${limit}`),
  topClients: (limit = 20) => request<TopClient[]>(`/api/v1/stats/top/clients?limit=${limit}`),
  queries: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    return request<PaginatedResponse<QueryLog>>(`/api/v1/queries?${qs}`);
  },
  deleteQueries: () => request<{ deleted: number }>("/api/v1/queries", { method: "DELETE" }),
  exportQueries: async (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    const res = await send(`/api/v1/queries/export?${qs}`);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "mydns-queries.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
  blocklistSources: () => request<BlocklistSource[]>("/api/v1/blocklists/sources"),
  createBlocklistSource: (data: BlocklistSourceInput) =>
    request<BlocklistSource>("/api/v1/blocklists/sources", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateBlocklistSource: (id: string, data: Partial<BlocklistSourceInput>) =>
    request<BlocklistSource>(`/api/v1/blocklists/sources/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteBlocklistSource: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/blocklists/sources/${id}`, { method: "DELETE" }),
  syncBlocklists: () =>
    request<{ entryCount: number; syncing: boolean; lastSyncAt: string | null }>(
      "/api/v1/blocklists/sync-all",
      { method: "POST" },
    ),
  blocklistStatus: () =>
    request<{ syncing: boolean; lastSyncAt: string | null; entryCount: number }>(
      "/api/v1/blocklists/status",
    ),
  rules: (type?: string) => request<Rule[]>(`/api/v1/rules${type ? `?type=${type}` : ""}`),
  createRule: (data: RuleInput) =>
    request<Rule>("/api/v1/rules", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateRule: (id: string, data: Partial<RuleInput>) =>
    request<Rule>(`/api/v1/rules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteRule: (id: string) => request<{ ok: boolean }>(`/api/v1/rules/${id}`, { method: "DELETE" }),
  devices: () => request<Device[]>("/api/v1/devices"),
  getDevice: (id: string) => request<Device>(`/api/v1/devices/${id}`),
  deviceQueries: (id: string, page = 1, limit = 50) =>
    request<PaginatedResponse<QueryLog>>(
      `/api/v1/devices/${id}/queries?page=${page}&limit=${limit}`,
    ),
  updateDevice: (id: string, data: DeviceInput) =>
    request<Device>(`/api/v1/devices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  settings: () => request<Settings>("/api/v1/settings"),
  updateSettings: (data: SettingsInput) =>
    request<Settings>("/api/v1/settings", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>("/api/v1/settings/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  systemInfo: () => request<SystemInfo>("/api/v1/system/info"),
  flushCache: () => request<{ ok: boolean }>("/api/v1/system/cache/flush", { method: "POST" }),
};
