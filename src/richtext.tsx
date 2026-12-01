import type { ReactNode } from "react";

// Minimal, XSS-safe markdown subset for Crisp messages: **bold**, __bold__,
// *italic*, _italic_, `code`, [label](url) and bare http(s) URLs. Rendered as
// React nodes, never innerHTML. Links call openUrl (the system browser)
// instead of navigating the webview.

const PATTERN =
  /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|`[^`]+`|\[[^\]]+\]\(https?:[^)\s]+\)|https?:\/\/[^\s)]+)/g;

export function renderRichText(
  text: string,
  openUrl: (url: string) => void,
): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;

  const link = (label: string, url: string) => (
    <a
      key={key++}
      href={url}
      onClick={(e) => {
        e.preventDefault();
        openUrl(url);
      }}
    >
      {label}
    </a>
  );

  for (const match of text.matchAll(PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) out.push(text.slice(last, index));
    const token = match[0];

    if (token.startsWith("**") || token.startsWith("__")) {
      out.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      out.push(<code key={key++}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const parsed = /^\[([^\]]+)\]\((https?:[^)\s]+)\)$/.exec(token);
      if (parsed) out.push(link(parsed[1], parsed[2]));
      else out.push(token);
    } else if (token.startsWith("http")) {
      out.push(link(token, token));
    } else {
      out.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    last = index + token.length;
  }

  if (last < text.length) out.push(text.slice(last));
  return out;
}
