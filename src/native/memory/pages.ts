import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import {
  brainExists,
  folderOf,
  forgetCount,
  projectMemoryName,
  sourceOf,
} from "@native/memory/brains";
import { memoryChanged } from "@native/memory/events";
import { mentionsOf } from "@native/memory/journal";
import { KiokuError, kioku } from "@native/memory/kioku";
import { cleanBody, errorCopy, mergeHits, searchHit } from "@native/memory/page-map";
import { readMemorySettings } from "@native/memory/settings";
import type { MemoryHit, MemoryPage, MemoryRef, MemoryScope } from "@native/memory/types";

const PER_MEMORY = 6;
const RESULTS = 12;
const USED_IN = 8;

let searchGeneration = 0;

function scopeBrains(scope?: MemoryScope): string[] {
  const personal = readMemorySettings().personal;
  if (scope) {
    const workspace = scope.workspaceId ? workspaceRepo.getById(scope.workspaceId) : null;
    const project = scope.projectId ? projectRepo.getById(scope.projectId) : null;
    return [personal, workspace?.brain, project && projectMemoryName(project)].filter(
      (name): name is string => Boolean(name),
    );
  }
  const shown = workspaceRepo.getAll().filter((workspace) => !workspace.archived);
  const shownIds = new Set(shown.map((workspace) => workspace.id));
  const projects = projectRepo
    .getAll()
    .filter((project) => shownIds.has(project.workspaceId))
    .map(projectMemoryName);
  return [personal, ...shown.map((workspace) => workspace.brain), ...projects].filter(
    (name): name is string => Boolean(name),
  );
}

export async function searchMemory(query: string, scope?: MemoryScope): Promise<MemoryHit[]> {
  const words = query.trim().replace(/^-+/, "");
  const generation = ++searchGeneration;
  if (!words) return [];
  const brains = [...new Set(scopeBrains(scope))].filter(brainExists);
  const lists = await Promise.all(
    brains.map((brain) =>
      kioku<{ hits?: unknown[] }>(["page", "search", words, "--limit", String(PER_MEMORY)], {
        cwd: folderOf(brain),
        stale: () => generation !== searchGeneration,
      })
        .then((result) =>
          (result.hits ?? [])
            .map((hit) => searchHit(hit, (name) => sourceOf(name)))
            .filter((hit): hit is MemoryHit => hit !== null),
        )
        .catch(() => []),
    ),
  );
  return generation === searchGeneration ? mergeHits(lists, RESULTS) : [];
}

const sessionTitle = (sessionId: string | null) => {
  const session = sessionId ? sessionRepo.getById(sessionId) : null;
  return session ? session.title || session.name : null;
};

function usage(ref: MemoryRef): Pick<MemoryPage, "savedIn" | "usedIn"> {
  const mentions = mentionsOf(ref).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const saved = mentions.find((mention) => mention.wrote && sessionTitle(mention.sessionId));
  const latest = new Map<string, { sessionId: string; title: string; at: string }>();
  for (const mention of mentions) {
    const title = sessionTitle(mention.sessionId);
    if (mention.wrote || !mention.sessionId || !title) continue;
    latest.set(mention.sessionId, { sessionId: mention.sessionId, title, at: mention.at });
  }
  return {
    savedIn: saved ? sessionTitle(saved.sessionId) : null,
    usedIn: [...latest.values()]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, USED_IN),
  };
}

const text = (value: unknown) => (typeof value === "string" && value ? value : null);

export async function getMemory(ref: MemoryRef): Promise<MemoryPage | null> {
  if (!brainExists(ref.brain)) return null;
  const page = await kioku<Record<string, unknown>>(["page", "show", ref.path], {
    cwd: folderOf(ref.brain),
  }).catch(() => null);
  if (!page) return null;
  const title = text(page.title) ?? ref.path;
  return {
    brain: ref.brain,
    path: ref.path,
    title,
    source: sourceOf(ref.brain),
    updatedAt: text(page.touched) ?? text(page.created),
    body: cleanBody(text(page.body) ?? "", title),
    ...usage(ref),
  };
}

export async function forgetMemory(ref: MemoryRef): Promise<void> {
  try {
    await kioku(["page", "forget", ref.path, "--brain", ref.brain], {
      cwd: folderOf(ref.brain),
      write: true,
    });
  } catch (error) {
    throw new Error(errorCopy(error instanceof KiokuError ? error.code : null));
  } finally {
    forgetCount(ref.brain);
    memoryChanged();
  }
}
