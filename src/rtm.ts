import io from "socket.io-client";
import { getConfig } from "./api";
import type { RtmStatus } from "./types";

// Crisp RTM relay speaks the Socket.IO v2 wire protocol; the official docs
// pin socket.io-client@2.x, so keep the pinned version in package.json.
const RTM_URL = "https://app.relay.crisp.chat";
const EVENT_NAMESPACES = ["message:send", "message:received", "message:updated"];

export interface RtmHandlers {
  onStatus: (status: RtmStatus, detail?: string) => void;
  /** Any session-affecting event: refetch that conversation + its messages. */
  onSessionActivity: (websiteId: string, sessionId: string) => void;
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const m = (err as { message?: unknown; description?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return String(err);
}

/**
 * Single RTM connection for the whole app (Crisp connection limits expect
 * this). Reconnects with an exponential backoff that resets on success.
 */
export function connectRtm(handlers: RtmHandlers): () => void {
  let socket: ReturnType<typeof io> | null = null;
  let disposed = false;
  let retry = 0;
  let retryTimer: number | undefined;

  const scheduleReconnect = () => {
    if (disposed) return;
    const delay = Math.min(30_000, 1_000 * 2 ** retry);
    retry += 1;
    retryTimer = window.setTimeout(connect, delay);
  };

  const connect = async () => {
    if (disposed) return;
    try {
      const cfg = await getConfig();
      handlers.onStatus("connecting");
      socket = io(RTM_URL, {
        path: "/",
        transports: ["websocket"],
        reconnection: false, // we run our own polite backoff
      });

      socket.on("connect", () => {
        handlers.onStatus("connecting", "authenticating…");
        socket!.emit("authentication", {
          username: cfg.identifier,
          password: cfg.key,
          events: EVENT_NAMESPACES,
        });
      });

      socket.on("authenticated", () => {
        retry = 0;
        handlers.onStatus("online");
      });

      const activity = (evt: { website_id?: string; session_id?: string }) => {
        if (evt?.website_id && evt?.session_id) {
          handlers.onSessionActivity(evt.website_id, evt.session_id);
        }
      };
      for (const ns of EVENT_NAMESPACES) {
        socket.on(ns, activity);
      }

      socket.on("disconnect", (reason?: string) => {
        console.warn("[rtm] disconnect:", reason);
        handlers.onStatus("offline", reason ?? "disconnected");
        scheduleReconnect();
      });
      socket.on("connect_error", (err?: unknown) => {
        const text = errText(err);
        console.warn("[rtm] connect_error:", text);
        handlers.onStatus("offline", text || "handshake failed");
        scheduleReconnect();
      });
      socket.on("error", () => socket?.disconnect());
    } catch {
      scheduleReconnect();
    }
  };

  connect();

  return () => {
    disposed = true;
    if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    socket?.disconnect();
  };
}
