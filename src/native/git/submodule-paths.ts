const MOVED_PATH = /^((?:rename|copy) (?:from|to) )("?)/gm;

// `--src-prefix` and `--dst-prefix` reach the `diff --git`, `---` and `+++` lines but not these.
export function prefixMovedPaths(patch: string, prefix: string): string {
  return patch.replace(MOVED_PATH, (_, head: string, quote: string) => `${head}${quote}${prefix}`);
}

export function innermostSubmodule(path: string, submodules: readonly string[]): string | null {
  let found: string | null = null;
  for (const submodule of submodules) {
    if (!path.startsWith(`${submodule}/`)) continue;
    if (!found || submodule.length > found.length) found = submodule;
  }
  return found;
}
