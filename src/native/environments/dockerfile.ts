export interface DockerStage {
  from: string;
  name?: string;
}

export interface DockerCopy {
  sources: string[];
  dest: string;
}

export interface ContextCopy {
  from: string;
  sources: string[];
}

export interface Dockerfile {
  stages: DockerStage[];
  sources: string[];
  copies: DockerCopy[];
  contextCopies: ContextCopy[];
  references: string[];
  cmd?: string;
}

function instructions(text: string): { keyword: string; args: string }[] {
  const joined = text
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n")
    .replace(/\\[ \t]*\n/g, " ");
  return joined
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const space = line.search(/\s/);
      return space === -1
        ? { keyword: line.toUpperCase(), args: "" }
        : { keyword: line.slice(0, space).toUpperCase(), args: line.slice(space + 1).trim() };
    });
}

function words(args: string): string[] {
  if (args.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(args);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return args.split(/\s+/).filter(Boolean);
}

const isUrl = (source: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(source);

function parseCopy(args: string): DockerCopy & { from?: string } {
  const flags = args.match(/^(?:--\S+\s+)*/)?.[0] ?? "";
  const from = /--from=(\S+)/.exec(flags)?.[1];
  const parts = words(args.slice(flags.length));
  return {
    sources: parts.slice(0, -1).filter((source) => !isUrl(source) && !source.startsWith("<<")),
    dest: parts.at(-1) ?? "",
    ...(from ? { from } : {}),
  };
}

const commandText = (args: string) => (args.startsWith("[") ? words(args).join(" ") : args);

function mounts(args: string): Record<string, string>[] {
  return [...args.matchAll(/--mount=(\S+)/g)].map((match) =>
    Object.fromEntries(
      (match[1] ?? "").split(",").map((pair) => {
        const [key = "", value = ""] = pair.split("=");
        return [key, value];
      }),
    ),
  );
}

const isBind = (options: Record<string, string>) => (options.type ?? "bind") === "bind";
const mountSource = (options: Record<string, string>) => options.source ?? options.src ?? ".";

export function parseDockerfile(text: string): Dockerfile {
  const stages: DockerStage[] = [];
  const sources: string[] = [];
  const copies: DockerCopy[] = [];
  const contextCopies: ContextCopy[] = [];
  const references: string[] = [];
  let cmd: string | undefined;
  for (const { keyword, args } of instructions(text)) {
    if (keyword === "FROM") {
      const parts = args.split(/\s+/).filter((word) => !word.startsWith("--"));
      const name = parts[1]?.toUpperCase() === "AS" ? parts[2] : undefined;
      stages.push({ from: parts[0] ?? "", ...(name ? { name } : {}) });
      if (parts[0]) references.push(parts[0]);
    } else if (keyword === "COPY" || keyword === "ADD") {
      const { from, ...copy } = parseCopy(args);
      if (from) {
        references.push(from);
        contextCopies.push({ from, sources: copy.sources });
      } else {
        sources.push(...copy.sources);
        copies.push(copy);
      }
    } else if (keyword === "RUN") {
      for (const options of mounts(args).filter(isBind)) {
        if (options.from) {
          references.push(options.from);
          contextCopies.push({ from: options.from, sources: [mountSource(options)] });
        } else {
          sources.push(mountSource(options));
        }
      }
    } else if (keyword === "CMD") {
      cmd = commandText(args);
    }
  }
  return {
    stages,
    sources: [...new Set(sources)],
    copies,
    contextCopies,
    references: [...new Set(references)],
    ...(cmd ? { cmd } : {}),
  };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function namedContextsUsed(
  dockerfile: Dockerfile,
  contexts: Readonly<Record<string, string>>,
): string[] {
  const stages = new Set(dockerfile.stages.flatMap((stage) => stage.name ?? []));
  return dockerfile.references.filter((name) => name in contexts && !stages.has(name));
}

export function replaceReferences(text: string, images: Readonly<Record<string, string>>): string {
  let out = text;
  for (const [name, image] of Object.entries(images)) {
    const word = escapeRegExp(name);
    out = out
      .replace(new RegExp(`(--from=)${word}(?=\\s|$)`, "gm"), `$1${image}`)
      .replace(new RegExp(`(--mount=\\S*?\\bfrom=)${word}(?=[,\\s]|$)`, "gm"), `$1${image}`)
      .replace(new RegExp(`^(\\s*FROM\\s+(?:--\\S+\\s+)*)${word}(?=\\s|$)`, "gim"), `$1${image}`);
  }
  return out;
}

export const hasStage = (dockerfile: Dockerfile, target: string) =>
  dockerfile.stages.some((stage) => stage.name?.toLowerCase() === target.toLowerCase());
