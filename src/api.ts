import { invoke } from "@tauri-apps/api/core";
import type { CrispConfig, Conversation, CrispMessage } from "./types";

let configPromise: Promise<CrispConfig> | null = null;

/** Cached app config (token keypair + website id) served by the Rust side. */
export function getConfig(): Promise<CrispConfig> {
  if (!configPromise) {
    configPromise = invoke<CrispConfig>("get_config");
  }
  return configPromise;
}

/** REST call routed through Rust (Basic auth + X-Crisp-Tier added there). */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const cfg = await getConfig();
  const fullPath = path.replace("{website_id}", cfg.website_id);
  return invoke<T>("api_request", { method, path: fullPath, body: body ?? null });
}

export const listConversations = (page: number) =>
  api<Conversation[]>("GET", `/website/{website_id}/conversations/${page}`);

export const getMessages = (sessionId: string, timestampBefore?: number) => {
  const q = timestampBefore ? `?timestamp_before=${timestampBefore}` : "";
  return api<CrispMessage[]>(
    "GET",
    `/website/{website_id}/conversation/${sessionId}/messages${q}`,
  );
};

export const sendMessageText = (sessionId: string, text: string) =>
  api<{ fingerprint: number }>(
    "POST",
    `/website/{website_id}/conversation/${sessionId}/message`,
    { type: "text", from: "operator", origin: "chat", content: text },
  );

// `from` names whose messages we are marking read: "user" = the visitor's
// messages were read by us. from:"operator" means the opposite direction and
// leaves the operator unread counter untouched.
export const markConversationRead = (sessionId: string) =>
  api<boolean>("PATCH", `/website/{website_id}/conversation/${sessionId}/read`, {
    from: "user",
    origin: "chat",
  });

export const setConversationState = (sessionId: string, state: string) =>
  api<boolean>("PATCH", `/website/{website_id}/conversation/${sessionId}/state`, { state });

/** Tray badge + tooltip reflect the unread count. */
export const setUnread = (count: number) => invoke<void>("set_unread", { count });

export const hideWindow = () => invoke<void>("window_hide");

export const exitApp = () => invoke<void>("app_exit");

/** Open a link in the system browser (http/https only). */
export const openUrl = (url: string) => invoke<void>("open_url", { url }).catch(() => {});
