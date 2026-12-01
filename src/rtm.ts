import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { RtmActivity, RtmStatus } from "./types";

// Live updates come from the Rust RTM client (webview websockets are not
// involved), which emits two Tauri events: rtm-status and rtm-activity.

export interface RtmHandlers {
  onStatus: (status: RtmStatus, detail?: string) => void;
  onSessionActivity: (activity: RtmActivity) => void;
}

const VALID_STATUS: RtmStatus[] = ["connecting", "online", "offline"];

export function connectRtm(handlers: RtmHandlers): () => void {
  let disposed = false;
  const unlisteners: UnlistenFn[] = [];

  void (async () => {
    try {
      unlisteners.push(
        await listen<{ status: string; detail: string | null }>("rtm-status", (event) => {
          if (disposed) return;
          const status = event.payload.status as RtmStatus;
          if (!VALID_STATUS.includes(status)) return;
          handlers.onStatus(status, event.payload.detail ?? undefined);
        }),
      );
      unlisteners.push(
        await listen<RtmActivity>("rtm-activity", (event) => {
          if (disposed) return;
          const act = event.payload;
          if (act?.website_id && act?.session_id) handlers.onSessionActivity(act);
        }),
      );
    } catch (e) {
      console.warn("[rtm] event subscription failed:", e);
    }
  })();

  return () => {
    disposed = true;
    for (const unlisten of unlisteners) unlisten();
  };
}
