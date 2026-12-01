import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { RtmActivity } from "./types";

let permissionKnown: boolean | null = null;

async function ensureGranted(): Promise<boolean> {
  if (permissionKnown !== null) return permissionKnown;
  if (await isPermissionGranted()) {
    permissionKnown = true;
    return true;
  }
  const result = await requestPermission();
  permissionKnown = result === "granted";
  return permissionKnown;
}

/** Desktop notification for an incoming visitor message. */
export async function notifyVisitorMessage(act: RtmActivity): Promise<void> {
  if (act.from !== "user") return;
  if (!(await ensureGranted())) return;

  const preview =
    act.type === "text" && typeof act.content === "string"
      ? act.content
      : `[${act.type ?? "message"}]`;

  sendNotification({
    title: act.user?.nickname
      ? `New message from ${act.user.nickname}`
      : "New visitor message",
    body: preview.slice(0, 140),
  });
}
