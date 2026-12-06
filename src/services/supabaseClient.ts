import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type BackendMode = "cloud" | "local";

const CONFIG_STORAGE_KEY = "momaid-supabase-config-v1";
const MODE_STORAGE_KEY = "momaid-backend-mode-v1";
const TEAM_CODE_PREFIX = "MOMAID-SYNC:";

const REALTIME_TABLES = [
  "order_lots",
  "order_sizes",
  "receiving_entries",
  "saved_colors",
  "saved_models",
  "expense_branches",
  "expense_categories",
  "expense_payers",
  "expense_budgets",
  "recurring_expenses",
  "expenses",
] as const;

let cachedClient: SupabaseClient | null = null;
let cachedConfigSig = "";
let cloudSessionActive = false;

export function getSupabaseConfig(): SupabaseConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseConfig>;
    const url = (parsed.url ?? "").trim().replace(/\/+$/, "");
    const anonKey = (parsed.anonKey ?? "").trim();
    if (!url || !anonKey) return null;
    return { url, anonKey };
  } catch {
    return null;
  }
}

export function saveSupabaseConfig(url: string, anonKey: string): SupabaseConfig {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  const cleanKey = anonKey.trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cleanUrl) && !cleanUrl.startsWith("https://")) {
    throw new Error("URL dự án Supabase cần bắt đầu bằng https://");
  }
  if (cleanKey.length < 20) {
    throw new Error("Anon / Publishable Key không hợp lệ");
  }
  const next: SupabaseConfig = { url: cleanUrl, anonKey: cleanKey };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
  cachedClient = null;
  cachedConfigSig = "";
  return next;
}

export function clearSupabaseConfig(): void {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
  cachedClient = null;
  cachedConfigSig = "";
  cloudSessionActive = false;
  setBackendMode("local");
}

export function getBackendMode(): BackendMode {
  const saved = localStorage.getItem(MODE_STORAGE_KEY);
  return saved === "cloud" ? "cloud" : "local";
}

export function setBackendMode(mode: BackendMode): void {
  localStorage.setItem(MODE_STORAGE_KEY, mode);
}

export function setCloudSessionActive(active: boolean): void {
  cloudSessionActive = active;
}

export function isCloudActive(): boolean {
  return cloudSessionActive && getBackendMode() === "cloud" && getSupabaseConfig() !== null;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedConfigSig === sig) {
    return cachedClient;
  }
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  cachedConfigSig = sig;
  return cachedClient;
}

export function encodeTeamConfigCode(cfg: SupabaseConfig): string {
  const json = JSON.stringify({ u: cfg.url, k: cfg.anonKey });
  const encoded = btoa(unescape(encodeURIComponent(json)));
  return `${TEAM_CODE_PREFIX}${encoded}`;
}

export function decodeTeamConfigCode(raw: string): SupabaseConfig {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(TEAM_CODE_PREFIX)) {
    throw new Error("Mã cấu hình nhóm cần bắt đầu bằng MOMAID-SYNC:");
  }
  try {
    const b64 = trimmed.slice(TEAM_CODE_PREFIX.length).trim();
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as { u?: string; k?: string };
    if (!parsed.u || !parsed.k) {
      throw new Error("Thiếu URL hoặc Key trong mã cấu hình");
    }
    return {
      url: parsed.u.trim().replace(/\/+$/, ""),
      anonKey: parsed.k.trim(),
    };
  } catch {
    throw new Error("Mã cấu hình nhóm không hợp lệ hoặc bị cắt thiếu ký tự");
  }
}

export async function signInCloud(email: string, password: string): Promise<User> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("Chưa cấu hình Supabase URL và Key");
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error || !data.user) {
    throw new Error(error?.message || "Đăng nhập thất bại");
  }
  cloudSessionActive = true;
  setBackendMode("cloud");
  return data.user;
}

export async function signOutCloud(): Promise<void> {
  const client = getSupabaseClient();
  if (client) {
    await client.auth.signOut().catch(() => {});
  }
  cloudSessionActive = false;
  setBackendMode("local");
}

export function subscribeRealtimeTables(onChange: () => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  let timer: number | null = null;
  const trigger = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      onChange();
    }, 450);
  };

  let channel = client.channel("momaid-realtime-sync");
  for (const tbl of REALTIME_TABLES) {
    channel = channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: tbl },
      trigger,
    );
  }
  channel.subscribe();

  return () => {
    if (timer !== null) window.clearTimeout(timer);
    void client.removeChannel(channel);
  };
}
