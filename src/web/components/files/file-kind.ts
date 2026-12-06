export type FileKind = "markdown" | "text" | "code" | "data" | "sheet" | "image" | "pdf" | "other";

const KINDS: Record<string, FileKind> = {
  md: "markdown",
  mdx: "markdown",
  markdown: "markdown",
  txt: "text",
  log: "text",
  rtf: "text",
  csv: "sheet",
  tsv: "sheet",
  xlsx: "sheet",
  xls: "sheet",
  numbers: "sheet",
  json: "data",
  jsonl: "data",
  yaml: "data",
  yml: "data",
  toml: "data",
  xml: "data",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  avif: "image",
  bmp: "image",
  ico: "image",
  svg: "image",
  pdf: "pdf",
};

const CODE = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "c",
  "h",
  "cpp",
  "cs",
  "php",
  "sh",
  "zsh",
  "bash",
  "sql",
  "html",
  "css",
  "scss",
]);

export function fileExtension(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function fileKind(path: string): FileKind {
  const extension = fileExtension(path);
  if (CODE.has(extension)) return "code";
  return KINDS[extension] ?? (extension ? "other" : "text");
}

export const filesLabel = (count: number) => (count === 1 ? "1 file" : `${count} files`);

export const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function joinPath(folder: string, path: string): string {
  return `${folder.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function relativeTo(folder: string, path: string): string {
  const base = `${folder.replace(/\/+$/, "")}/`;
  return path.startsWith(base) ? path.slice(base.length) : path.replace(/^\.\//, "");
}

export function parentFolder(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash > 0 ? path.slice(0, slash) : path;
}

export function pickFile(
  paths: readonly string[],
  requested: string | null,
  chosen: string | null,
): string | null {
  if (requested) return requested;
  if (chosen && paths.includes(chosen)) return chosen;
  return paths[0] ?? null;
}
