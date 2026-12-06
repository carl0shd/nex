const SEGMENT = /^[A-Za-z0-9_-]+$/;
const FALLBACK_OWNER = "me";

function cleanSegment(value: string, max: number): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, max)
    .replace(/[-_]+$/g, "");
}

export function sanitizeOwner(login: string | null | undefined): string {
  return cleanSegment(login ?? "", 39) || FALLBACK_OWNER;
}

export const isBrainName = (name: string) => {
  const parts = name.split("/");
  return parts.length === 2 && parts.every((part) => SEGMENT.test(part));
};

export const personalBrainName = (owner: string) => `${owner}/memory`;

export const ownerOf = (brain: string | null | undefined): string | null =>
  brain && isBrainName(brain) ? brain.split("/")[0] : null;

const slug = (name: string) => cleanSegment(name.toLowerCase(), 32) || "memory";

const shortId = (id: string) => cleanSegment(id, 64).replaceAll("-", "").slice(0, 6) || "nex";

export function workspaceBrainName(owner: string, workspace: { id: string; name: string }) {
  return `${owner}/ws-${slug(workspace.name)}-${shortId(workspace.id)}`;
}

export function projectBrainName(owner: string, project: { id: string; name: string }) {
  return `${owner}/${slug(project.name)}-${shortId(project.id)}`;
}
