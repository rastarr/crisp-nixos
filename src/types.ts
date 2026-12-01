// Subset of the Crisp REST API data model used by this client.
// Full reference: https://docs.crisp.chat/references/rest-api/v1/

export interface CrispConfig {
  identifier: string;
  key: string;
  website_id: string;
}

export type ConversationState = "pending" | "unresolved" | "resolved";

export interface ConversationMeta {
  nickname?: string;
  email?: string;
  phone?: string;
  address?: string;
  avatar?: string;
  segments?: string[];
}

export interface Conversation {
  session_id: string;
  website_id: string;
  state: ConversationState;
  availability: string;
  is_verified?: boolean;
  is_blocked?: boolean;
  created_at: number;
  updated_at: number;
  meta?: ConversationMeta;
  /** Per-participant counters. Only `operator` means "we have unread
   * messages"; `visitor` counts what the visitor has not seen. */
  unread?: { operator?: number; visitor?: number };
}

export type MessageFrom = "user" | "operator";

export interface CrispMessage {
  fingerprint?: number;
  session_id?: string;
  type: string; // text | file | image | animation | ...
  from: MessageFrom;
  origin: string;
  content: unknown; // string for text, object for rich types
  user?: { nickname?: string; user_id?: string };
  timestamp?: number;
}

export type RtmStatus = "connecting" | "online" | "offline";

/** Payload of a Crisp RTM event, as forwarded by the Rust side. */
export interface RtmActivity {
  website_id: string;
  session_id: string;
  from?: string;
  type?: string;
  content?: unknown;
  user?: { nickname?: string };
}
