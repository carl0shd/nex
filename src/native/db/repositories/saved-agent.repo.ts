import { randomUUID } from "crypto";
import { getDb } from "@native/db/database";
import type { CreateSavedAgentInput, SavedAgent, UpdateSavedAgentInput } from "@native/db/types";

interface SavedAgentRow {
  id: string;
  workspace_id: string;
  name: string;
  icon: string;
  color: string;
  instructions: string;
  model: string;
  effort: string;
  mode: string;
  mcp_servers: string | null;
  project_id: string | null;
  account_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function parseServers(value: string | null): string[] | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : null;
  } catch {
    return null;
  }
}

function toSavedAgent(row: SavedAgentRow): SavedAgent {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    instructions: row.instructions,
    model: row.model,
    effort: row.effort,
    mode: row.mode,
    mcpServers: parseServers(row.mcp_servers),
    projectId: row.project_id,
    accountId: row.account_id,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const storedServers = (value: string[] | null | undefined) =>
  value === null || value === undefined ? null : JSON.stringify(value);

export function getAll(): SavedAgent[] {
  const rows = getDb()
    .prepare("SELECT * FROM saved_agents ORDER BY sort_order, created_at")
    .all() as SavedAgentRow[];
  return rows.map(toSavedAgent);
}

export function getByWorkspace(workspaceId: string): SavedAgent[] {
  const rows = getDb()
    .prepare("SELECT * FROM saved_agents WHERE workspace_id = ? ORDER BY sort_order, created_at")
    .all(workspaceId) as SavedAgentRow[];
  return rows.map(toSavedAgent);
}

export function getById(id: string): SavedAgent | null {
  const row = getDb().prepare("SELECT * FROM saved_agents WHERE id = ?").get(id) as
    | SavedAgentRow
    | undefined;
  return row ? toSavedAgent(row) : null;
}

export function create(input: CreateSavedAgentInput): SavedAgent {
  const db = getDb();
  const order = db
    .prepare(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM saved_agents WHERE workspace_id = ?",
    )
    .get(input.workspaceId) as { next: number };
  const row = db
    .prepare(
      `INSERT INTO saved_agents (id, workspace_id, name, icon, color, instructions, model, effort, mode, mcp_servers, project_id, account_id, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .get(
      randomUUID(),
      input.workspaceId,
      input.name,
      input.icon ?? "bot",
      input.color ?? "",
      input.instructions ?? "",
      input.model ?? "",
      input.effort ?? "",
      input.mode ?? "",
      storedServers(input.mcpServers),
      input.projectId ?? null,
      input.accountId ?? null,
      order.next,
    ) as SavedAgentRow;
  return toSavedAgent(row);
}

const COLUMNS: Record<keyof UpdateSavedAgentInput, string> = {
  name: "name",
  icon: "icon",
  color: "color",
  instructions: "instructions",
  model: "model",
  effort: "effort",
  mode: "mode",
  mcpServers: "mcp_servers",
  projectId: "project_id",
  accountId: "account_id",
  sortOrder: "sort_order",
};

export function update(id: string, input: UpdateSavedAgentInput): SavedAgent {
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(COLUMNS) as [keyof UpdateSavedAgentInput, string][]) {
    const value = input[key];
    if (value === undefined) continue;
    fields.push(`${column} = ?`);
    values.push(key === "mcpServers" ? storedServers(input.mcpServers) : value);
  }
  fields.push("updated_at = datetime('now')");
  values.push(id);
  const row = getDb()
    .prepare(`UPDATE saved_agents SET ${fields.join(", ")} WHERE id = ? RETURNING *`)
    .get(...values) as SavedAgentRow | undefined;
  if (!row) throw new Error(`Agent not found: ${id}`);
  return toSavedAgent(row);
}

export function remove(id: string): void {
  getDb().prepare("DELETE FROM saved_agents WHERE id = ?").run(id);
}

export function reorder(workspaceId: string, orderedIds: string[]): void {
  const db = getDb();
  const stmt = db.prepare(
    "UPDATE saved_agents SET sort_order = ? WHERE id = ? AND workspace_id = ?",
  );
  db.transaction((ids: string[]) => {
    ids.forEach((id, index) => stmt.run(index, id, workspaceId));
  })(orderedIds);
}
