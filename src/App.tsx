import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import {
  listConversations,
  getMessages,
  sendMessageText,
  markConversationRead,
  setConversationState,
  setUnread,
  hideWindow,
  exitApp,
  openUrl,
} from "./api";
import { connectRtm } from "./rtm";
import { notifyVisitorMessage } from "./notif";
import { gravatarUrl } from "./md5";
import { renderRichText } from "./richtext";
import type {
  Conversation,
  ConversationState,
  CrispMessage,
  RtmStatus,
} from "./types";

type Filter = "all" | ConversationState;
const FILTERS: Filter[] = ["all", "pending", "unresolved", "resolved"];

interface MessageView {
  kind: "bubble" | "system";
  text: string;
  url?: string;
}

/** Crisp events usually carry only a namespace, e.g. "state:resolved". */
function eventText(text?: string, namespace?: string): string {
  if (text) return text;
  if (!namespace) return "event";
  const [scope, action] = namespace.split(":");
  if (scope === "state" && action) return `Conversation ${action}`;
  return namespace.split(":").join(" ");
}

/** Map every Crisp message type to something readable; system events are
 * rendered as centred lines rather than bubbles. */
function messageView(m: CrispMessage): MessageView {
  const c = m.content as
    | string
    | { text?: string; name?: string; url?: string; namespace?: string; type?: string }
    | null
    | undefined;

  if (typeof c === "string") {
    return { kind: m.type === "event" || m.type === "note" ? "system" : "bubble", text: c };
  }

  switch (m.type) {
    case "event":
      return { kind: "system", text: eventText(c?.text, c?.namespace) };
    case "note":
      return { kind: "system", text: c?.text ?? "note" };
    case "file":
      return { kind: "bubble", text: `📎 ${c?.name ?? "file"}`, url: c?.url };
    case "animation":
      return { kind: "bubble", text: "🎬 animation", url: c?.url };
    case "audio":
      return { kind: "bubble", text: "🎧 audio", url: c?.url };
    case "picker":
    case "field":
    case "carousel":
      return { kind: "bubble", text: c?.text ?? `[${m.type}]` };
    case "text":
      return { kind: "bubble", text: c?.text ?? "" };
    default:
      return { kind: "bubble", text: c?.text ?? `[${m.type ?? "message"}]` };
  }
}

function countryName(code?: string): string {
  if (!code) return "";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "Bangkok, Thailand" from the visitor's geolocation metadata. */
function locationText(c: Conversation): string {
  const geo = c.meta?.device?.geolocation;
  const parts = [geo?.city, countryName(geo?.country)].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return c.meta?.address ?? "";
}

function Avatar({ c, size }: { c: Conversation; size: "sm" | "lg" }) {
  const name = conversationTitle(c);
  // Crisp leaves meta.avatar empty for plain web-visitor sessions even when
  // the visitor supplied an email; their web app falls back to Gravatar, so
  // do the same (d=404 keeps missing gravatars as a clean failure).
  const url = c.meta?.avatar?.trim() || gravatarUrl(c.meta?.email);
  // Remember which URL failed so a broken image degrades to a letter tile
  // instead of a broken-image glyph (and different conversations recover).
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (url && failedUrl !== url) {
    return (
      <img
        className={`avatar ${size}`}
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
      />
    );
  }
  return (
    <span className={`avatar ${size} letter`} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function conversationTitle(c: Conversation): string {
  return c.meta?.nickname || c.meta?.email || c.session_id.slice(0, 8);
}

function formatTime(ts?: number): string {
  if (!ts) return "";
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}


export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<CrispMessage[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [rtmStatus, setRtmStatus] = useState<RtmStatus>("connecting");
  const [rtmDetail, setRtmDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [version, setVersion] = useState("");
  const [updateVersion, setUpdateVersion] = useState("");
  const selectedRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => {});
    const pending = listen<{ version: string }>("update-available", (event) => {
      setUpdateVersion(event.payload.version);
    });
    return () => {
      pending.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const loadMessages = useCallback(async (sessionId: string) => {
    setLoadingMessages(true);
    try {
      const msgs = await getMessages(sessionId);
      setMessages(msgs);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const loadConversations = useCallback(async (page: number, append: boolean) => {
    try {
      const batch = await listConversations(page);
      setConversations((prev) => {
        const base = append ? prev.filter((c) => !batch.some((b) => b.session_id === c.session_id)) : [];
        return [...base, ...batch].sort((a, b) => b.updated_at - a.updated_at);
      });
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoadingList(false);
    }
  }, []);

  const select = useCallback(
    async (sessionId: string) => {
      setSelected(sessionId);
      setMessages([]);
      await loadMessages(sessionId);
      try {
        await markConversationRead(sessionId);
        // The list carries the operator unread counters; refresh so the
        // badge and tray reflect what was just marked read.
        await loadConversations(1, false);
      } catch {
        /* non-fatal */
      }
    },
    [loadMessages, loadConversations],
  );

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || !selected || sending) return;
    setSending(true);
    try {
      await sendMessageText(selected, text);
      setDraft("");
      await loadMessages(selected);
      await loadConversations(1, false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  }, [draft, selected, sending, loadMessages, loadConversations]);

  const resolve = useCallback(async () => {
    if (!selected) return;
    try {
      await setConversationState(selected, "resolved");
      setConversations((prev) =>
        prev.map((c) =>
          c.session_id === selected ? { ...c, state: "resolved" as ConversationState } : c,
        ),
      );
    } catch (e) {
      setError(String(e));
    }
  }, [selected]);

  // Initial load + RTM subscription (single socket for app lifetime).
  useEffect(() => {
    loadConversations(1, false);
    const disconnect = connectRtm({
      onStatus: (status, detail) => {
        setRtmStatus(status);
        setRtmDetail(detail ?? "");
      },
      onSessionActivity: (act) => {
        const isOpen = selectedRef.current === act.session_id;
        const inView = isOpen && !document.hidden;

        if (act.from === "user" && inView) {
          // The visitor's message is on screen right now: acknowledge it,
          // then refresh counters so list chip, tray badge and title clear.
          markConversationRead(act.session_id)
            .then(() => loadConversations(1, false))
            .catch(() => {});
        } else {
          // A conversation changed elsewhere: refresh list order/state.
          loadConversations(1, false);
        }

        if (isOpen) loadMessages(act.session_id);

        // Notify about visitor messages that arrive out of view.
        if (act.from === "user" && !inView) {
          notifyVisitorMessage(act);
        }
      },
    });
    return disconnect;
  }, [loadConversations, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const visible = useMemo(
    () => (filter === "all" ? conversations : conversations.filter((c) => c.state === filter)),
    [conversations, filter],
  );

  const selectedConversation = conversations.find((c) => c.session_id === selected) ?? null;

  const unreadCount = useMemo(
    () => conversations.filter((c) => (c.unread?.operator ?? 0) > 0).length,
    [conversations],
  );

  // Tray badge + tooltip follow the unread count.
  useEffect(() => {
    setUnread(unreadCount).catch((e) => console.warn("[tray] set_unread failed:", e));
  }, [unreadCount]);

  // Restoring the window onto a conversation that gained messages while
  // hidden counts as reading it.
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) return;
      const sid = selectedRef.current;
      if (!sid) return;
      const conv = conversationsRef.current.find((c) => c.session_id === sid);
      if ((conv?.unread?.operator ?? 0) > 0) {
        markConversationRead(sid)
          .then(() => loadConversations(1, false))
          .catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadConversations]);

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          Crisp for NixOS
          {version && <span className="version">v{version}</span>}
          {updateVersion && (
            <span
              className="update-chip"
              title={`v${updateVersion} is available.\n\nNixOS flake input:  nix flake update crisp-nixos\nnix profile:       nix profile upgrade --refresh crisp-nixos`}
            >
              v{updateVersion} available
            </span>
          )}
        </span>
        <nav className="tabs">
          {FILTERS.map((f) => (
            <button
              key={f}
              className={filter === f ? "tab active" : "tab"}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </nav>
        <div className="topbar-right">
          <span
            className={`dot ${rtmStatus}`}
            title={`RTM: ${rtmStatus}${rtmDetail ? ` — ${rtmDetail}` : ""}`}
          />
          {rtmStatus !== "online" && rtmDetail && (
            <span className="rtm-detail" title={rtmDetail}>
              {rtmDetail}
            </span>
          )}
          <button className="ghost" onClick={() => loadConversations(1, false)}>
            Refresh
          </button>
          <button
            className="win-btn"
            title="Hide to tray"
            onClick={() => hideWindow().catch(() => {})}
          >
            &#8211;
          </button>
          <button
            className="win-btn"
            title="Quit Crisp for NixOS"
            onClick={() => exitApp().catch(() => {})}
          >
            &#10005;
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner">
          {error}
          <button className="ghost" onClick={() => setError(null)}>
            dismiss
          </button>
        </div>
      )}

      <main className="main">
        <aside className="list">
          {loadingList && <div className="placeholder">Loading conversations…</div>}
          {!loadingList && visible.length === 0 && (
            <div className="placeholder">No conversations.</div>
          )}
          {visible.map((c) => {
            const unread = (c.unread?.operator ?? 0) > 0;
            return (
              <button
                key={c.session_id}
                className={selected === c.session_id ? "conv active" : "conv"}
                onClick={() => select(c.session_id)}
              >
                <div className="conv-top">
                  <Avatar c={c} size="sm" />
                  <span className="conv-name">{conversationTitle(c)}</span>
                  <span className="conv-time">{formatTime(c.updated_at)}</span>
                </div>
                <div className="conv-bottom">
                  <span className={`state-chip ${c.state}`}>{c.state}</span>
                  {unread && <span className="unread">unread</span>}
                </div>
              </button>
            );
          })}
          {conversations.length > 0 && (
            <button className="ghost more" onClick={() => loadConversations(2, true)}>
              Load more
            </button>
          )}
        </aside>

        <section className="chat">
          {!selected && <div className="placeholder">Select a conversation.</div>}
          {selected && (
            <>
              <div className="chat-header">
                {selectedConversation && <Avatar c={selectedConversation} size="lg" />}
                <div className="chat-id">
                  <div className="chat-title">
                    {selectedConversation
                      ? conversationTitle(selectedConversation)
                      : selected}
                  </div>
                  {selectedConversation && (
                    <div className="chat-sub">
                      {[
                        selectedConversation.meta?.email,
                        locationText(selectedConversation),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                </div>
                {selectedConversation && selectedConversation.state !== "resolved" && (
                  <button className="ghost" onClick={resolve}>
                    Resolve
                  </button>
                )}
              </div>
              <div className="messages">
                {loadingMessages && <div className="placeholder">Loading…</div>}
                {messages.map((m, i) => {
                  const view = messageView(m);
                  const key = m.fingerprint ?? i;
                  if (view.kind === "system") {
                    return (
                      <div key={key} className="system-row">
                        <span>{view.text}</span>
                      </div>
                    );
                  }
                  return (
                    <div key={key} className={`bubble-row ${m.from}`}>
                      <div className={`bubble ${m.from}`}>
                        <div className="bubble-user">{m.user?.nickname ?? m.from}</div>
                        <div className="bubble-text">
                          {view.url ? (
                            <a
                              href={view.url}
                              onClick={(e) => {
                                e.preventDefault();
                                openUrl(view.url!);
                              }}
                            >
                              {view.text}
                            </a>
                          ) : (
                            renderRichText(view.text, openUrl)
                          )}
                        </div>
                        <div className="bubble-time">{formatTime(m.timestamp)}</div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
              <div className="composer">
                <textarea
                  value={draft}
                  placeholder="Reply as operator… (Enter to send, Shift+Enter for newline)"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <button disabled={sending || !draft.trim()} onClick={send}>
                  {sending ? "Sending…" : "Send"}
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
