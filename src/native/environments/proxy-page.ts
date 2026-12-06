import { NEX_MARK_PNG } from "./proxy-mark";

export interface ProxyPage {
  tone: "quiet" | "waiting" | "starting";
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
  --page: #ffffff; --ink: #1d1d1d; --ink-3: #6b6d6a; --ink-4: #9b9c98; --fill: rgb(29 29 29 / 5%);
}
@media (prefers-color-scheme: dark) {
  :root { --page: #0e0e0f; --ink: #ededee; --ink-3: #98989c; --ink-4: #6e6e73; --fill: rgb(237 237 240 / 6%); }
}
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body {
  display: grid; place-items: center; padding: 24px;
  background: var(--page); color: var(--ink); text-align: center;
  font: 13px/1.5 "Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  -webkit-font-smoothing: antialiased; user-select: none; cursor: default;
}
main { max-width: 400px; animation: rise 300ms cubic-bezier(0.23, 1, 0.32, 1) both; }
img { display: block; height: 44px; width: auto; margin: 0 auto 28px; }
h1 { margin: 0; font-size: 20px; line-height: 1.3; font-weight: 600; letter-spacing: -0.02em; overflow-wrap: anywhere; }
p { margin: 8px 0 0; font-size: 15px; line-height: 1.55; color: var(--ink-3); overflow-wrap: anywhere; }
.address {
  display: inline-flex; align-items: center; gap: 7px; max-width: 100%; margin-top: 22px; padding: 7px 14px;
  border-radius: 999px; background: var(--fill); font-size: 13px; font-weight: 500; color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.address svg { flex: none; width: 13px; height: 13px; fill: none; stroke: var(--ink-4); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.address span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.address { padding-right: 6px; }
.copy {
  all: unset; display: grid; place-items: center; width: 24px; height: 24px; margin-left: 2px; border-radius: 999px;
  color: var(--ink-4); cursor: pointer; transition: background-color 150ms ease-out, color 150ms ease-out, scale 150ms ease-out;
}
.copy:hover { background: var(--fill); color: var(--ink); }
.copy:active { scale: 0.92; }
.copy:focus-visible { outline: 2px solid var(--ink-4); outline-offset: 1px; }
.copy svg { stroke: currentColor; }
.copy .done { display: none; }
.copied .copy .idle { display: none; }
.copied .copy .done { display: block; }
@keyframes rise { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) { main { animation: none !important; } }
`;

const GLOBE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>';

const COPY_ICONS =
  '<svg class="idle" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
  '<svg class="done" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const COPY_SCRIPT = `<script>
document.querySelector(".copy").addEventListener("click", (event) => {
  const pill = event.currentTarget.closest(".address");
  const text = location.href;
  const fallback = () => {
    const field = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  };
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).catch(fallback).finally(() => {
    pill.classList.add("copied");
    clearTimeout(pill.timer);
    pill.timer = setTimeout(() => pill.classList.remove("copied"), 1400);
  });
});
</script>`;

export function proxyPageHtml(page: ProxyPage): string {
  const refresh = page.retrySeconds
    ? `<meta http-equiv="refresh" content="${page.retrySeconds}">`
    : "";
  const address = page.address
    ? `<span class="address" title="${escapeHtml(page.address)}">${GLOBE}<span>${escapeHtml(page.address)}</span><button class="copy" type="button" aria-label="Copy address" title="Copy address">${COPY_ICONS}</button></span>`
    : "";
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
<img src="${NEX_MARK_PNG}" alt="">
<h1>${escapeHtml(page.title)}</h1>
<p>${escapeHtml(page.detail)}</p>
${address}
</main>
${page.address ? COPY_SCRIPT : ""}
</body>
</html>
`;
}
