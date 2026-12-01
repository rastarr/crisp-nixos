import io, { type Socket } from "socket.io-client";
import { api, getConfig } from "./api";
import type { RtmStatus } from "./types";

// RTM connection flow mirrors the official client (crisp-im/node-crisp-api):
// 1. GET /plugin/connect/endpoints returns the host-affinity relay URL
// 2. socket.io v4 client connects to that origin + path, websocket transport
// 3. "authentication" emit carries { username, password, tier, events }

const EVENT_NAMESPACES = ["message:send", "message:received", "message:updated"];

export interface RtmActivity {
  websiteId: string;
  sessionId: string;
  from?: string;
  type?: string;
  content?: unknown;
  user?: { nickname?: string };
}

export interface RtmHandlers {
  onStatus: (status: RtmStatus, detail?: string) => void;
  onSessionActivity: (activity: RtmActivity) => void;
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return String(err);
}

/**
 * Single RTM connection for the whole app (Crisp connection limits expect
 * this). Reconnects with an exponential backoff that resets on success.
 */
export function connectRtm(handlers: RtmHandlers): () => void {
  let socket: Socket | null = null;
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
      const endpoints = await api<{ socket: { app: string } }>(
        "GET",
        "/plugin/connect/endpoints",
      );
      const url = new URL(endpoints.socket.app);

      handlers.onStatus("connecting", "connecting…");
      socket = io(url.origin, {
        path: url.pathname || "/",
        transports: ["websocket"],
        reconnection: false, // we run our own polite backoff
      });

      socket.on("connect", () => {
        handlers.onStatus("connecting", "authenticating…");
        socket!.emit("authentication", {
          username: cfg.identifier,
          password: cfg.key,
          tier: "plugin",
          events: EVENT_NAMESPACES,
        });
      });

      socket.on("authenticated", () => {
        retry = 0;
        handlers.onStatus("online");
      });

      const activity = (evt: Record<string, unknown>) => {
        const websiteId = evt["website_id"];
        const sessionId = evt["session_id"];
        if (typeof websiteId === "string" && typeof sessionId === "string") {
          handlers.onSessionActivity({
            websiteId,
            sessionId,
            from: typeof evt["from"] === "string" ? evt["from"] : undefined,
            type: typeof evt["type"] === "string" ? evt["type"] : undefined,
            content: evt["content"],
            user: (evt["user"] as RtmActivity["user"]) ?? undefined,
          });
        }
      };
      for (const ns of EVENT_NAMESPACES) {
        socket.on(ns, activity);
      }

      socket.on("unauthorized", () => {
        handlers.onStatus("offline", "authentication rejected");
        socket?.disconnect();
      });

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
    } catch (e) {
      const text = errText(e);
      console.warn("[rtm] setup failed:", text);
      handlers.onStatus("offline", text || "endpoint lookup failed");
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
