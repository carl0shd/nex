import { sep } from "path";

export function isInside(root: string, target: string): boolean {
  const base = root.endsWith(sep) ? root.slice(0, -1) : root;
  return target === base || target.startsWith(base + sep);
}
