const STOP_WORDS = new Set([
  "a",
  "about",
  "all",
  "also",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "can",
  "could",
  "do",
  "does",
  "for",
  "from",
  "has",
  "have",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "let",
  "lets",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "please",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "this",
  "those",
  "to",
  "us",
  "was",
  "we",
  "were",
  "will",
  "with",
  "would",
  "you",
  "your",
  "al",
  "como",
  "con",
  "cuando",
  "de",
  "del",
  "donde",
  "el",
  "en",
  "es",
  "esa",
  "ese",
  "eso",
  "esta",
  "este",
  "esto",
  "hay",
  "la",
  "las",
  "le",
  "les",
  "lo",
  "los",
  "mas",
  "mi",
  "mis",
  "muy",
  "nos",
  "o",
  "para",
  "pero",
  "por",
  "porque",
  "que",
  "se",
  "si",
  "sin",
  "son",
  "su",
  "sus",
  "te",
  "tu",
  "tus",
  "un",
  "una",
  "unas",
  "unos",
  "y",
  "ya",
]);

export const SLUG_WORDS = 4;
export const TITLE_LENGTH = 80;
export const FALLBACK_SLUG = "new-task";

const SENTENCE_END = /[.!?…](?=\s|$)/;

export function firstSentence(message: string): string {
  const line =
    message
      .split("\n")
      .map((item) => item.trim())
      .find(Boolean) ?? "";
  const end = line.search(SENTENCE_END);
  return (end === -1 ? line : line.slice(0, end + 1)).trim();
}

export function clipTitle(text: string, length = TITLE_LENGTH): string {
  const clean = text.replace(/\s+/g, " ").trim().replace(/\.$/, "");
  if (clean.length <= length) return clean;
  const cut = clean.slice(0, length - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > length / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const mentionWord = (path: string) =>
  (path.split("/").filter(Boolean).at(-1) ?? "").replace(/\.[^.]*$/, "");

export function cleanWords(text: string): string[] {
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/@(\S+)/g, (_, path: string) => ` ${mentionWord(path)} `)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean);
}

export function slugWords(text: string, max = SLUG_WORDS): string[] {
  return cleanWords(text)
    .filter((word) => !STOP_WORDS.has(word))
    .slice(0, max);
}

export function ruleSlug(message: string): string {
  const words = slugWords(firstSentence(message));
  return words.length ? words.join("-") : FALLBACK_SLUG;
}

export function withPrefix(slug: string, prefix: string): string {
  const clean = prefix.replace(/\/+$/, "");
  return clean ? `${clean}/${slug}` : slug;
}

export interface RefineProposal {
  title: string | null;
  branch: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function objectIn(text: string): Record<string, unknown> | null {
  const unfenced = text.replace(/```(?:json)?/g, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(unfenced.slice(start, end + 1));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function resultLine(stdout: string): Record<string, unknown> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return isRecord(parsed) ? parsed : null;
  const results = parsed.filter((item) => isRecord(item) && item.type === "result");
  const last: unknown = results.at(-1);
  return isRecord(last) ? last : null;
}

const oneLine = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/\s+/g, " ")
        .replace(/^["'“”]+|["'“”]+$/g, "")
        .trim()
    : "";

function answerIn(stdout: string): Record<string, unknown> | null {
  const result = resultLine(stdout);
  if (!result || result.is_error === true || typeof result.result !== "string") return null;
  return objectIn(result.result);
}

export function parseRefineOutput(stdout: string): RefineProposal | null {
  const answer = answerIn(stdout);
  if (!answer) return null;
  const title = oneLine(answer.title);
  const branch = oneLine(answer.branch);
  if (!title && !branch) return null;
  return { title: title ? clipTitle(title) : null, branch: branch || null };
}

export function refinedBranch(proposed: string, prefix: string): string | null {
  const words = slugWords(proposed);
  return words.length ? withPrefix(words.join("-"), prefix) : null;
}

export function parseBranchOutput(stdout: string): string | null {
  return oneLine(answerIn(stdout)?.branch) || null;
}

const textOf = (content: unknown): string => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block): block is { type: "text"; text: string } => {
      const item = block as { type?: unknown; text?: unknown };
      return item.type === "text" && typeof item.text === "string";
    })
    .map((block) => block.text)
    .join("\n");
};

export function conversationDigest(title: string, entries: readonly unknown[], max = 4000): string {
  const lines = entries.flatMap((entry) => {
    if (!isRecord(entry) || (entry.type !== "user" && entry.type !== "assistant")) return [];
    const message = isRecord(entry.message) ? entry.message : null;
    const text = textOf(message?.content).trim();
    return text ? [`${entry.type === "user" ? "User" : "Claude"}: ${text}`] : [];
  });
  const body = lines.join("\n\n");
  const tail = body.length > max ? body.slice(-max) : body;
  return [title && `Title: ${title}`, tail].filter(Boolean).join("\n\n");
}
