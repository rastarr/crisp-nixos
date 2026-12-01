import io from "socket.io-client";
import { getConfig } from "./api";
import type { RtmStatus } from "./types";

// Crisp RTM relay speaks the Socket.IO v2 wire protocol; the official docs
// pin socket.io-client@2.x, so keep the pinned version in package.json.
const RTM_URL = "https://app.relay.crisp.chat";
const EVENT_NAMESPACES = ["message:send", "message:received", "message:updated"];

export interface RtmHandlers {
  onStatus: (status: RtmStatus) => void;
  /** Any session-affecting event: refetch that conversation + its messages. */
  onSessionActivity: (websiteId: string, sessionId: string) => void;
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
    handlers.onStatus("offline");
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
        socket!.emit("authentication", {
          username: cfg.identifier,
          password: cfg.key,
          events: EVENT_NAMESPACES,
          rooms: [cfg.website_id],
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
        scheduleReconnect();
      });
      socket.on("connect_error", (err?: unknown) => {
        console.warn("[rtm] connect_error:", err);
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
