import { randomUUID } from "crypto";
import { getDb } from "@native/db/database";
import type {
  Session,
  CreateSessionInput,
  UpdateSessionInput,
  PanelLayout,
} from "@native/db/types";

export const DEFAULT_SESSION_WIDTH = 600;

interface SessionRow {
  id: string;
  project_id: string;
  agent_id: string | null;
  account_id: string | null;
  name: string;
  title: string;
  branch: string;
  base_branch: string;
  worktree_path: string;
  notes_path: string;
  symlinks: string;
  status: string;
  opens: number;
  created_at: string;
  last_opened: string;
  diff_visible: number;
  notes_visible: number;
  vertical_layout: string | null;
  horizontal_layout: string | null;
  sort_order: number;
  width: number;
  env_slug: string;
  env_off: number;
  minimized: number;
  kind: string;
  parent_id: string | null;
  saved_agent_id: string | null;
  run_trigger: string | null;
  run_result: string | null;
  run_late: number;
  run_seen: number;
  archived: number;
  archived_at: string | null;
}

function parseLayout(value: string | null): PanelLayout | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as PanelLayout;
  } catch {
    return null;
  }
}

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    projectId: row.project_id,
    agentId: row.agent_id,
    accountId: row.account_id,
    name: row.name,
    title: row.title,
    branch: row.branch,
    baseBranch: row.base_branch,
    worktreePath: row.worktree_path,
    notesPath: row.notes_path,
    symlinks: JSON.parse(row.symlinks),
    status: row.status as Session["status"],
    opens: row.opens,
    createdAt: row.created_at,
    lastOpened: row.last_opened,
    diffVisible: row.diff_visible === 1,
    notesVisible: row.notes_visible === 1,
    verticalLayout: parseLayout(row.vertical_layout),
    horizontalLayout: parseLayout(row.horizontal_layout),
    sortOrder: row.sort_order,
    width: row.width,
    envSlug: row.env_slug ?? "",
    envOff: row.env_off === 1,
    minimized: row.minimized === 1,
    kind: (row.kind ?? "worktree") as Session["kind"],
    parentId: row.parent_id ?? null,
    savedAgentId: row.saved_agent_id ?? null,
    runTrigger: (row.run_trigger ?? null) as Session["runTrigger"],
    runResult: (row.run_result ?? null) as Session["runResult"],
    runLate: row.run_late === 1,
    runSeen: row.run_seen === 1,
    archived: row.archived === 1,
    archivedAt: row.archived_at ?? null,
  };
}

export function getAll(): Session[] {
  const rows = getDb()
    .prepare("SELECT * FROM sessions WHERE archived = 0 ORDER BY sort_order ASC, created_at DESC")
    .all() as SessionRow[];
  return rows.map(toSession);
}

export function getByProject(projectId: string): Session[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM sessions WHERE project_id = ? AND archived = 0 ORDER BY sort_order ASC, created_at DESC",
    )
    .all(projectId) as SessionRow[];
  return rows.map(toSession);
}

export function getByName(name: string, projectId?: string): Session | null {
  const sql = projectId
    ? "SELECT * FROM sessions WHERE name = ? AND project_id = ?"
    : "SELECT * FROM sessions WHERE name = ?";
  const args = projectId ? [name, projectId] : [name];
  const row = getDb()
    .prepare(sql)
    .get(...args) as SessionRow | undefined;
  return row ? toSession(row) : null;
}

export function getById(id: string): Session | null {
  const row = getDb().prepare("SELECT * FROM sessions WHERE id = ?").get(id) as
    | SessionRow
    | undefined;
  return row ? toSession(row) : null;
}

export function getActive(): Session[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM sessions WHERE status = 'active' AND archived = 0 ORDER BY sort_order ASC, last_opened DESC",
    )
    .all() as SessionRow[];
  return rows.map(toSession);
}

export function create(input: CreateSessionInput): Session {
  const max = getDb().prepare("SELECT MAX(sort_order) AS m FROM sessions").get() as {
    m: number | null;
  };
  const nextOrder = (max.m ?? -1) + 1;

  const row = getDb()
    .prepare(
      `INSERT INTO sessions (id, project_id, agent_id, account_id, name, title, branch, base_branch, worktree_path, notes_path, symlinks, sort_order, width, env_off, kind, parent_id, saved_agent_id, run_trigger, run_late)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .get(
      input.id ?? randomUUID(),
      input.projectId,
      input.agentId ?? null,
      input.accountId ?? null,
      input.name,
      input.title ?? "",
      input.branch,
      input.baseBranch,
      input.worktreePath,
      input.notesPath ?? "",
      JSON.stringify(input.symlinks ?? []),
      nextOrder,
      DEFAULT_SESSION_WIDTH,
      input.envOff ? 1 : 0,
      input.kind ?? "worktree",
      input.parentId ?? null,
      input.savedAgentId ?? null,
      input.runTrigger ?? null,
      input.runLate ? 1 : 0,
    ) as SessionRow;
  return toSession(row);
}

export function reorder(orderedIds: string[]): void {
  const db = getDb();
  const stmt = db.prepare("UPDATE sessions SET sort_order = ? WHERE id = ?");
  const tx = db.transaction((ids: string[]) => {
    ids.forEach((id, idx) => stmt.run(idx, id));
  });
  tx(orderedIds);
}

export function update(id: string, input: UpdateSessionInput): Session {
  const fields: string[] = [];
  const values: unknown[] = [];

  if (input.title !== undefined) {
    fields.push("title = ?");
    values.push(input.title);
  }
  if (input.status !== undefined) {
    fields.push("status = ?");
    values.push(input.status);
  }
  if (input.opens !== undefined) {
    fields.push("opens = ?");
    values.push(input.opens);
  }
  if (input.lastOpened !== undefined) {
    fields.push("last_opened = ?");
    values.push(input.lastOpened);
  }
  if (input.diffVisible !== undefined) {
    fields.push("diff_visible = ?");
    values.push(input.diffVisible ? 1 : 0);
  }
  if (input.notesVisible !== undefined) {
    fields.push("notes_visible = ?");
    values.push(input.notesVisible ? 1 : 0);
  }
  if (input.verticalLayout !== undefined) {
    fields.push("vertical_layout = ?");
    values.push(input.verticalLayout === null ? null : JSON.stringify(input.verticalLayout));
  }
  if (input.horizontalLayout !== undefined) {
    fields.push("horizontal_layout = ?");
    values.push(input.horizontalLayout === null ? null : JSON.stringify(input.horizontalLayout));
  }
  if (input.width !== undefined) {
    fields.push("width = ?");
    values.push(input.width);
  }
  if (input.minimized !== undefined) {
    fields.push("minimized = ?");
    values.push(input.minimized ? 1 : 0);
  }
  if (input.accountId !== undefined) {
    fields.push("account_id = ?");
    values.push(input.accountId);
  }
  if (input.branch !== undefined) {
    fields.push("branch = ?");
    values.push(input.branch);
  }
  if (input.runResult !== undefined) {
    fields.push("run_result = ?");
    values.push(input.runResult);
  }
  if (input.runSeen !== undefined) {
    fields.push("run_seen = ?");
    values.push(input.runSeen ? 1 : 0);
  }
  if (input.savedAgentId !== undefined) {
    fields.push("saved_agent_id = ?");
    values.push(input.savedAgentId);
  }

  if (fields.length === 0) {
    const row = getDb().prepare("SELECT * FROM sessions WHERE id = ?").get(id) as SessionRow;
    return toSession(row);
  }

  values.push(id);
  const row = getDb()
    .prepare(`UPDATE sessions SET ${fields.join(", ")} WHERE id = ? RETURNING *`)
    .get(...values) as SessionRow;
  return toSession(row);
}

export interface WorktreeConversion {
  name: string;
  branch: string;
  baseBranch: string;
  worktreePath: string;
  symlinks: string[];
  envSlug: string;
}

export function convertToWorktree(id: string, input: WorktreeConversion): Session {
  const row = getDb()
    .prepare(
      `UPDATE sessions SET kind = 'worktree', name = ?, branch = ?, base_branch = ?, worktree_path = ?, symlinks = ?, env_slug = ?, env_off = 0 WHERE id = ? RETURNING *`,
    )
    .get(
      input.name,
      input.branch,
      input.baseBranch,
      input.worktreePath,
      JSON.stringify(input.symlinks),
      input.envSlug,
      id,
    ) as SessionRow | undefined;
  if (!row) throw new Error(`Session not found: ${id}`);
  return toSession(row);
}

export function setEnvSlug(id: string, slug: string): void {
  getDb().prepare("UPDATE sessions SET env_slug = ? WHERE id = ?").run(slug, id);
}

export function setEnvOff(id: string, off: boolean): void {
  getDb()
    .prepare("UPDATE sessions SET env_off = ? WHERE id = ?")
    .run(off ? 1 : 0, id);
}

export function getArchived(): Session[] {
  const rows = getDb()
    .prepare("SELECT * FROM sessions WHERE archived = 1 ORDER BY archived_at DESC")
    .all() as SessionRow[];
  return rows.map(toSession);
}

function setArchived(id: string, archived: boolean): Session {
  const row = getDb()
    .prepare(
      `UPDATE sessions SET archived = ?, archived_at = ${archived ? "datetime('now')" : "NULL"} WHERE id = ? RETURNING *`,
    )
    .get(archived ? 1 : 0, id) as SessionRow | undefined;
  if (!row) throw new Error(`Session not found: ${id}`);
  return toSession(row);
}

export const archive = (id: string): Session => setArchived(id, true);
export const restore = (id: string): Session => setArchived(id, false);

export function getChildren(parentId: string): Session[] {
  const rows = getDb()
    .prepare("SELECT * FROM sessions WHERE parent_id = ? AND archived = 0 ORDER BY created_at ASC")
    .all(parentId) as SessionRow[];
  return rows.map(toSession);
}

export function getBySavedAgent(savedAgentId: string): Session[] {
  const rows = getDb()
    .prepare("SELECT * FROM sessions WHERE saved_agent_id = ? ORDER BY created_at DESC")
    .all(savedAgentId) as SessionRow[];
  return rows.map(toSession);
}

export function remove(id: string): void {
  getDb().prepare("DELETE FROM sessions WHERE id = ?").run(id);
}
