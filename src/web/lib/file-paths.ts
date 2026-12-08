export const filesLabel = (count: number) => (count === 1 ? "1 file" : `${count} files`);

export function relativeTo(folder: string, path: string): string {
  const base = `${folder.replace(/\/+$/, "")}/`;
  return path.startsWith(base) ? path.slice(base.length) : path.replace(/^\.\//, "");
}
