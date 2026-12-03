export interface ProxyPage {
  tone: "quiet" | "waiting";
  status: string;
  title: string;
  detail: string;
  text: string;
  address?: string;
  retrySeconds?: number;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ESCAPES[char]);

export const wantsHtml = (accept: string | undefined) => Boolean(accept?.includes("text/html"));

const STYLE = `
:root {
  color-scheme: light dark;
  --page: #f5f4f2; --ink: #1d1d1d; --ink-3: #6b6d6a; --ink-4: #9b9c98;
  --line: rgb(29 29 29 / 8%); --orange: #b57d1c;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #0e0e0f; --ink: #ededee; --ink-3: #98989c; --ink-4: #6e6e73;
    --line: rgb(237 237 240 / 8%); --orange: #d89c32;
  }
}
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body {
  display: grid; place-items: center; padding: 24px;
  background: var(--page); color: var(--ink);
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}
main { width: 100%; max-width: 420px; animation: rise 250ms cubic-bezier(0.23, 1, 0.32, 1) both; }
.status { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-3); }
.dot { width: 7px; height: 7px; border-radius: 999px; background: var(--ink-4); }
.waiting .dot { background: var(--orange); animation: pulse 1.6s ease-in-out infinite; }
h1 { margin: 14px 0 0; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
p { margin: 6px 0 0; color: var(--ink-3); overflow-wrap: anywhere; }
.address {
  display: inline-block; margin-top: 20px; padding: 3px 9px; border-radius: 999px;
  font-size: 12px; color: var(--ink-3); box-shadow: inset 0 0 0 1px var(--line);
  font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
footer { position: fixed; bottom: 20px; left: 0; right: 0; text-align: center; font-size: 11px; color: var(--ink-4); }
@keyframes rise { from { opacity: 0; transform: translateY(6px); } }
@keyframes pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { main, .dot { animation: none !important; } }
`;

export function proxyPageHtml(page: ProxyPage): string {
  const refresh = page.retrySeconds
    ? `<meta http-equiv="refresh" content="${page.retrySeconds}">`
    : "";
  const address = page.address ? `<span class="address">${escapeHtml(page.address)}</span>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${refresh}
<title>${escapeHtml(page.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main class="${page.tone}">
<div class="status"><span class="dot"></span>${escapeHtml(page.status)}</div>
<h1>${escapeHtml(page.title)}</h1>
<p>${escapeHtml(page.detail)}</p>
${address}
</main>
<footer>Nex</footer>
</body>
</html>
`;
}
