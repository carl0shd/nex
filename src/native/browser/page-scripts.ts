export const PAGE_TEXT_MAX = 12_000;

export interface PageSnapshot {
  title: string;
  url: string;
  text: string;
  refs: number;
}

export interface PageTarget {
  x: number;
  y: number;
  label: string;
}

export const SNAPSHOT_SCRIPT = `(() => {
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=combobox],[contenteditable=""],[contenteditable=true]';
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "svg", "SVG", "IFRAME"]);
  const ROLES = { A: "link", BUTTON: "button", SELECT: "select", TEXTAREA: "textbox", SUMMARY: "button" };
  const clean = (value) => String(value ?? "").replace(/\\s+/g, " ").trim();
  const hidden = (el) => {
    const style = getComputedStyle(el);
    return style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse";
  };
  const sized = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const roleOf = (el) => {
    const role = el.getAttribute("role");
    if (role) return role;
    if (el.tagName === "INPUT") {
      if (["checkbox", "radio"].includes(el.type)) return el.type;
      if (["submit", "button", "reset", "image"].includes(el.type)) return "button";
      return "textbox";
    }
    return ROLES[el.tagName] ?? "element";
  };
  const labelled = (el) => {
    const id = el.getAttribute("aria-labelledby");
    const byId = id && id.split(/\\s+/).map((part) => document.getElementById(part)?.innerText).join(" ");
    const label = el.labels?.[0]?.innerText;
    return byId || label || "";
  };
  const nameOf = (el) =>
    clean(el.getAttribute("aria-label") || labelled(el) || el.innerText || el.getAttribute("placeholder") || el.title || el.getAttribute("alt") || el.name || el.value).slice(0, 80);
  const refs = [null];
  window.__nexRefs = refs;
  const lines = [];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = clean(child.textContent);
        if (text && !(child.parentElement && hidden(child.parentElement))) lines.push(text);
        continue;
      }
      if (child.nodeType !== 1 || SKIP.has(child.tagName)) continue;
      if (getComputedStyle(child).display === "none") continue;
      if (child.matches(INTERACTIVE) && !hidden(child) && sized(child)) {
        const ref = refs.push(child) - 1;
        let extra = "";
        if ((child.tagName === "INPUT" || child.tagName === "TEXTAREA") && child.type !== "password" && child.value) {
          extra += ' value="' + clean(child.value).slice(0, 60) + '"';
        }
        if (child.tagName === "SELECT") extra += ' value="' + clean(child.selectedOptions[0]?.textContent) + '"';
        if (child.checked || child.getAttribute("aria-checked") === "true") extra += " checked";
        if (child.disabled || child.getAttribute("aria-disabled") === "true") extra += " disabled";
        if (child.getAttribute("aria-expanded") === "true") extra += " expanded";
        if (child.tagName === "A") extra += " -> " + child.getAttribute("href");
        lines.push("[" + ref + "] " + roleOf(child) + ' "' + nameOf(child) + '"' + extra);
        if (child.tagName === "SELECT" || child.tagName === "TEXTAREA" || child.tagName === "INPUT") continue;
        if (child.querySelector(INTERACTIVE)) walk(child);
        continue;
      }
      if (/^H[1-6]$/.test(child.tagName) && !hidden(child)) {
        lines.push("#".repeat(Number(child.tagName[1])) + " " + clean(child.innerText));
        continue;
      }
      if (child.getAttribute("role") === "dialog" || child.tagName === "DIALOG" || child.getAttribute("aria-modal") === "true") {
        lines.push("--- dialog " + clean(child.getAttribute("aria-label") || labelled(child)) + " ---");
      }
      if (child.shadowRoot) walk(child.shadowRoot);
      walk(child);
    }
  };
  if (document.body) walk(document.body);
  const text = lines.filter((line, index) => line !== lines[index - 1]).join("\\n");
  return { title: document.title, url: location.href, text, refs: refs.length - 1 };
})()`;

export type ElementPick = { ref: number } | { selector: string };

const findElement = (pick: ElementPick) =>
  "ref" in pick
    ? `window.__nexRefs?.[${pick.ref}]`
    : `document.querySelector(${JSON.stringify(pick.selector)})`;

const refScript = (pick: ElementPick, body: string) => `(() => {
  const el = ${findElement(pick)};
  if (!el || !el.isConnected) return null;
  ${body}
})()`;

export const HTML_MAX = 40_000;
export const EVAL_MAX = 20_000;

export const htmlScript = (selector: string | null) => `(() => {
  const root = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : "document.documentElement"};
  if (!root) return null;
  const copy = root.cloneNode(true);
  copy.querySelectorAll("script, style, noscript, svg path").forEach((node) => node.remove());
  [copy, ...copy.querySelectorAll("*")].forEach((node) => node.removeAttribute("style"));
  return copy.outerHTML.replace(/\\s{2,}/g, " ");
})()`;

export const evalScript = (code: string) => `(async () => {
  const run = async () => { ${code}
  };
  const value = await run();
  if (value === undefined) return "undefined";
  if (value instanceof Element) return value.outerHTML.slice(0, ${EVAL_MAX});
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
})()`;

export const targetScript = (ref: ElementPick) =>
  refScript(
    ref,
    `el.scrollIntoView({ block: "center", inline: "center" });
  const rect = el.getBoundingClientRect();
  const label = String(el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.value || "").replace(/\\s+/g, " ").trim().slice(0, 60);
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, label };`,
  );

export const focusScript = (ref: ElementPick, clear: boolean) =>
  refScript(
    ref,
    `el.scrollIntoView({ block: "center" });
  el.focus();
  if (${clear}) {
    if (typeof el.select === "function") el.select();
    else document.execCommand("selectAll");
  }
  const id = el.getAttribute("aria-labelledby");
  const name = el.getAttribute("aria-label") || (id && document.getElementById(id)?.innerText) || el.labels?.[0]?.innerText || el.getAttribute("placeholder") || el.name || "";
  return String(name).replace(/\\s+/g, " ").trim().slice(0, 40);`,
  );

const SCROLLS = {
  down: "window.scrollBy(0, window.innerHeight * 0.8)",
  up: "window.scrollBy(0, -window.innerHeight * 0.8)",
  top: "window.scrollTo(0, 0)",
  bottom: "window.scrollTo(0, document.documentElement.scrollHeight)",
} as const;

export type ScrollDirection = keyof typeof SCROLLS;
export const SCROLL_DIRECTIONS = Object.keys(SCROLLS) as ScrollDirection[];

export const scrollScript = (direction: ScrollDirection) =>
  `(() => { ${SCROLLS[direction]}; return Math.round(window.scrollY); })()`;

const KEY_CODES: Record<string, string> = {
  enter: "Enter",
  tab: "Tab",
  escape: "Escape",
  esc: "Escape",
  backspace: "Backspace",
  delete: "Delete",
  space: "Space",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
};

export const KEY_NAMES = [
  "Enter",
  "Tab",
  "Escape",
  "Backspace",
  "Delete",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
];

export const keyCodeFor = (key: string): string | null =>
  KEY_CODES[key.trim().toLowerCase()] ?? null;

export function isTaskHost(hostname: string, slug: string | null): boolean {
  if (!slug) return false;
  const host = hostname.toLowerCase();
  const task = slug.toLowerCase();
  return [".nex", ".localhost"].some(
    (domain) => host === `${task}${domain}` || host.endsWith(`.${task}${domain}`),
  );
}

export function webAddress(input: string): URL | null {
  try {
    const url = new URL(input);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function clipText(text: string, max = PAGE_TEXT_MAX): string {
  return text.length > max ? `${text.slice(0, max)}\n… (page text cut at ${max} characters)` : text;
}
