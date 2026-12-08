import { useEffect, useState } from "react";
import { agentDisplayName } from "@native/agents/agent-display";
import type {
  Agent,
  AgentAccount,
  Project,
  SavedAgent,
  Session,
  Workspace,
} from "@native/db/types";
import type { AccountUsage } from "@native/usage/types";
import type { AgentKind } from "@/components/atoms/agent-logo";
import type { Effort } from "@/components/composer/effort";
import { resolveModel } from "@/components/composer/models";
import type { PermissionMode } from "@/components/composer/permission-menu";
import type { AgentOption } from "@/components/new-task/agent-picker";
import type { NewTaskProject, PlaceWorkspace } from "@/components/new-task/place-pickers";
import { useAgentModels } from "@/hooks/use-agent-models";
import type { NewTaskDraft } from "@/hooks/use-task-fields";
import { agentMessage } from "@/lib/agent-message";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { URGENT_TOAST_MS, notify } from "@/lib/notify";
import { recentProjectId } from "@/lib/recent-project";
import { taskTitle } from "@/lib/task-branch";
import { activeLimit, type AccountLimits } from "@/lib/usage";
import { workspaceIcon } from "@/lib/workspace-icons";
import { workspaceImageUrl } from "@/lib/workspace-image";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useSettingsStore } from "@/stores/settings.store";
import { PERSONAL_PLACE } from "@/components/new-task/place-pickers";
import { useWorkspaceStore } from "@/stores/workspace.store";

function agentKind(slug: string): AgentKind {
  if (slug.startsWith("claude")) return "claude";
  return "shell";
}

type AgentVersions = Record<string, string | null>;

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

function agentOptions(
  agents: Agent[],
  accounts: AgentAccount[],
  versions: AgentVersions,
  usage: AccountUsage[],
): AgentOption[] {
  return agents.map((agent) => {
    const version = versions[agent.id];
    return {
      id: agentKind(agent.slug),
      name: agentDisplayName(agent.slug, agent.name),
      shortName: agentKind(agent.slug) === "claude" ? "Claude" : undefined,
      detail: version ? `v${version}` : "",
      installed: true,
      accounts: accounts
        .filter((account) => account.agentId === agent.id)
        .toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault))
        .map((account) => {
          const limits = usage.find((item) => item.accountId === account.id);
          return {
            id: account.id,
            name: account.name,
            plan: limits?.subscriptionType ? capitalize(limits.subscriptionType) : undefined,
            usedPercent: usedPercent(limits),
          };
        }),
    };
  });
}

function usedPercent(limits: AccountLimits | undefined): number | undefined {
  const percent = limits ? activeLimit(limits).percent : null;
  return percent === null ? undefined : Math.round(percent);
}

function placeWorkspace(workspace: Workspace): PlaceWorkspace {
  return {
    id: workspace.id,
    name: workspace.name,
    color: workspace.color,
    image: workspaceImageUrl(workspace.customImage),
    icon: workspaceIcon(workspace.icon),
  };
}

function toDialogProjects(projects: Project[], workspaces: Workspace[]): NewTaskProject[] {
  return workspaces
    .filter((workspace) => !workspace.archived)
    .flatMap((workspace) =>
      projects
        .filter((project) => project.workspaceId === workspace.id)
        .map((project) => ({
          id: project.id,
          name: project.name,
          path: project.path,
          workspace: placeWorkspace(workspace),
        })),
    );
}

type Defaults = { model: string; effort: Effort; mode: PermissionMode };

function changedSettings(saved: SavedAgent, draft: NewTaskDraft, defaults: Defaults) {
  return (
    draft.model !== (saved.model || defaults.model) ||
    draft.effort !== (saved.effort || defaults.effort) ||
    draft.mode !== (saved.mode || defaults.mode)
  );
}

export type NewTaskLauncher = NonNullable<ReturnType<typeof useNewTaskLauncher>>;

export function useNewTaskLauncher(onStarted?: () => void) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const ensurePersonalWorkspace = useWorkspaceStore((s) => s.ensurePersonalWorkspace);
  const projects = useWorkspaceStore((s) => s.projects);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const startChat = useWorkspaceStore((s) => s.startChat);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const savedAgents = useSavedAgentsStore((s) => s.agents);
  const setAddAgentHint = useSettingsStore((s) => s.setAddAgentHint);
  const prefs = usePreferencesStore((s) => s.prefs);
  const models = useAgentModels();
  const [data, setData] = useState<{ agents: Agent[]; accounts: AgentAccount[] } | null>(null);
  const [starting, setStarting] = useState(false);
  const [versions, setVersions] = useState<AgentVersions>({});
  const [usage, setUsage] = useState<AccountUsage[]>([]);

  useEffect(() => {
    let cancelled = false;
    void window.api.usage
      .getSummary()
      .then((summary) => !cancelled && setUsage(summary.accounts))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([window.api.getAgents(), window.api.getAgentAccounts()]).then(
      ([agents, accounts]) => {
        if (cancelled) return;
        setData({ agents, accounts });
        void Promise.all(
          agents.map(
            async (agent) => [agent.id, await window.api.getAgentVersion(agent.id)] as const,
          ),
        ).then((entries) => !cancelled && setVersions(Object.fromEntries(entries)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return null;

  const visible = workspaces.filter((workspace) => !workspace.archived);
  const defaults: Defaults = {
    model: resolveModel(models, prefs.model)?.id ?? prefs.model,
    effort: prefs.effort as Effort,
    mode: prefs.permissions as PermissionMode,
  };

  const launch = async (draft: NewTaskDraft, prompt: string, title: string): Promise<Session> => {
    const agent = data.agents.find((item) => agentKind(item.slug) === draft.agent.agent);
    const withAttachments = Boolean(agent) && draft.attachments.length > 0;
    const firstMessage = withAttachments ? undefined : prompt || undefined;
    const settings = { model: draft.model, effort: draft.effort, mode: draft.mode };
    const saved = savedAgents.find((item) => item.id === draft.savedAgent);

    if (saved) {
      const started = await window.api.runSavedAgent({
        agentId: saved.id,
        message: prompt,
        content: withAttachments ? await agentMessage(prompt, draft.attachments) : undefined,
        title,
        agentSettings: changedSettings(saved, draft, defaults) ? settings : undefined,
        projectId: draft.project,
      });
      openTask(started.id);
      return started;
    }

    const workspaceId =
      draft.workspace === PERSONAL_PLACE ? (await ensurePersonalWorkspace()).id : draft.workspace;
    const session = await startChat({
      workspaceId,
      projectId: draft.project ?? undefined,
      title,
      agentId: agent?.id,
      accountId: agent ? draft.agent.account : undefined,
      prompt: firstMessage,
      agentSettings: settings,
      resumeClaudeSession: draft.resume ?? undefined,
    });
    if (withAttachments) {
      await window.api.agentSend(session.id, await agentMessage(prompt, draft.attachments));
    }
    return session;
  };

  const start = async (draft: NewTaskDraft): Promise<boolean> => {
    const message = draft.message.trim();
    const title =
      taskTitle(message) || draft.resume?.title || draft.attachments[0]?.name || "New conversation";
    const prompt = message;
    const place = draft.project
      ? projects.find((item) => item.id === draft.project)?.name
      : draft.workspace === PERSONAL_PLACE
        ? "Personal"
        : visible.find((item) => item.id === draft.workspace)?.name;

    setStarting(true);
    try {
      const session = await launch(draft, prompt, title);
      if (message && !draft.resume) {
        void window.api.refineSessionTitle(session.id, message);
      }
      setAddAgentHint(false);
      setStarting(false);
      onStarted?.();
      return true;
    } catch (error) {
      setStarting(false);
      const detail = ipcErrorMessage(error);
      notify(
        {
          tone: "red",
          status: "Failed",
          meta: place,
          title: "Couldn’t start the conversation",
          code: detail,
          actions: [
            { label: "Try again", kind: "neutral", onClick: () => void start(draft) },
            {
              label: "Copy error",
              kind: "ghost",
              onClick: () => void navigator.clipboard.writeText(detail),
            },
          ],
        },
        { duration: URGENT_TOAST_MS },
      );
      return false;
    }
  };

  const dialogProjects = toDialogProjects(projects, workspaces);

  return {
    projects: dialogProjects,
    recentProject: recentProjectId(
      sessions,
      dialogProjects.map((project) => project.id),
    ),
    workspaces: visible.map(placeWorkspace),
    agents: agentOptions(data.agents, data.accounts, versions, usage),
    savedAgents: savedAgents.filter((agent) =>
      visible.some((workspace) => workspace.id === agent.workspaceId),
    ),
    models,
    defaults,
    starting,
    start,
  };
}
