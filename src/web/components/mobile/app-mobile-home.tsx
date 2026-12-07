import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { NewTaskDraft } from "@/hooks/use-task-fields";
import { AskField } from "@/components/mobile/ask-field";
import { AppNotificationsRow } from "@/components/mobile/app-notifications-row";
import { ConnectionBanner } from "@/components/mobile/connection-banner";
import { MobileHome, WorkspaceSheet } from "@/components/mobile/mobile-home";
import { NewSheet } from "@/components/mobile/new-sheet";
import { PERSONAL_PLACE } from "@/components/new-task/place-pickers";
import type { SidebarEntry } from "@/components/sidebar/types";
import { useNewTaskLauncher, type NewTaskLauncher } from "@/hooks/use-new-task-launcher";
import { useNow } from "@/hooks/use-now";
import { useStartWorkStep } from "@/hooks/use-start-work-step";
import { startWorkStepLabel } from "@/lib/start-work-step";
import { filterCounts, mobileHomeSections, rowMeta, type RowWaiting } from "@/lib/mobile-home";
import { sidebarSections } from "@/lib/sidebar-model";
import { permissionPrompt } from "@/lib/tool-display";
import { workspaceMark } from "@/lib/workspace-mark";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useMobileStore } from "@/stores/mobile.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const AGE_REFRESH_MS = 60_000;

function chatDraft(launcher: NewTaskLauncher, message: string, workspace: string): NewTaskDraft {
  const claude = launcher.agents.find((option) => option.id === "claude");
  return {
    message,
    project: null,
    workspace,
    worktree: false,
    base: "",
    branch: "",
    agent: { agent: "claude", account: claude?.accounts?.[0]?.id },
    savedAgent: null,
    model: launcher.defaults.model,
    effort: launcher.defaults.effort,
    mode: launcher.defaults.mode,
    environment: false,
    attachments: [],
    resume: null,
  };
}

export function AppMobileHome() {
  const navigate = useNavigate();
  const rawWorkspaces = useWorkspaceStore((s) => s.workspaces);
  const personalWorkspace = useWorkspaceStore((s) => s.personalWorkspace);
  const projects = useWorkspaceStore((s) => s.projects);
  const generalProjects = useWorkspaceStore((s) => s.generalProjects);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const terminals = useWorkspaceStore((s) => s.terminals);
  const loaded = useWorkspaceStore((s) => s.loaded);
  const showOverview = useWorkspaceStore((s) => s.showOverview);
  const environments = useEnvironmentsStore((s) => s.tasks);
  const savedAgents = useSavedAgentsStore((s) => s.agents);
  const requests = usePermissionStore((s) => s.requests);
  const workspaceId = useMobileStore((s) => s.workspaceId);
  const filter = useMobileStore((s) => s.filter);
  const query = useMobileStore((s) => s.query);
  const setWorkspace = useMobileStore((s) => s.setWorkspace);
  const setFilter = useMobileStore((s) => s.setFilter);
  const setQuery = useMobileStore((s) => s.setQuery);
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [agentId, setAgentId] = useState<string | null>(null);
  const now = useNow(AGE_REFRESH_MS);
  const launcher = useNewTaskLauncher(() => setCreating(false));
  const startAgent = (id: string) => {
    setAgentId(id);
    setCreating(true);
  };
  const create = () => {
    setAgentId(null);
    setCreating(true);
  };
  const startStep = useStartWorkStep(Boolean(launcher?.starting));

  useEffect(() => showOverview(), [showOverview]);

  const workspaces = useMemo(
    () => rawWorkspaces.filter((workspace) => !workspace.archived).map(workspaceMark),
    [rawWorkspaces],
  );
  const selected = workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  const scope = selected?.id ?? null;

  const sections = useMemo(
    () =>
      sidebarSections({
        workspaces: rawWorkspaces,
        personalWorkspace,
        projects,
        generalProjects,
        sessions,
        terminals,
        environments,
        savedAgents,
        asking: new Set(requests.map((request) => request.sessionId)),
      }),
    [
      rawWorkspaces,
      personalWorkspace,
      projects,
      generalProjects,
      sessions,
      terminals,
      environments,
      savedAgents,
      requests,
    ],
  );
  const options = { workspaceId: scope, filter, query };
  const home = mobileHomeSections(sections, options);
  const counts = filterCounts(sections, options);

  const metaFor = (entry: SidebarEntry) => {
    const session = sessions.find((item) => item.id === entry.id);
    const request = requests.find((item) => item.sessionId === entry.id);
    const prompt =
      request && permissionPrompt(request.tool, request.input, session?.worktreePath ?? "");
    const waiting: RowWaiting | undefined = request && {
      tool: request.tool,
      title: prompt?.title ?? null,
      subject: prompt?.subject ?? null,
    };
    return rowMeta(entry, { branch: session?.branch, waiting, now });
  };

  const chosenAgent = agentId ? savedAgents.find((agent) => agent.id === agentId) : undefined;
  const place = chosenAgent?.workspaceId ?? scope ?? workspaces[0]?.id ?? PERSONAL_PLACE;
  const startChat = (message: string) => {
    if (!launcher) return false;
    return launcher.start(chatDraft(launcher, message, place));
  };
  const firstProject = launcher?.projects.find((project) => project.workspace.id === place);

  return (
    <>
      <MobileHome
        workspace={selected}
        onPickWorkspace={() => setPicking(true)}
        query={query}
        onQueryChange={setQuery}
        filter={filter}
        counts={counts}
        onFilterChange={setFilter}
        home={home}
        loaded={loaded}
        metaFor={metaFor}
        onOpen={(id) => navigate(`/task/${id}`)}
        onStartAgent={startAgent}
        banner={<ConnectionBanner />}
        notice={<AppNotificationsRow />}
        composer={
          <AskField
            placeholder="Ask anything"
            busy={launcher?.starting}
            disabled={!launcher}
            onSend={startChat}
            onAdd={create}
          />
        }
      />
      <WorkspaceSheet
        open={picking}
        onOpenChange={setPicking}
        workspaces={workspaces}
        selected={scope}
        onSelect={setWorkspace}
      />
      {launcher && (
        <NewSheet
          key={`${place}:${chosenAgent?.id ?? ""}`}
          open={creating}
          onOpenChange={setCreating}
          projects={launcher.projects}
          workspaces={launcher.workspaces}
          agents={launcher.agents}
          savedAgents={launcher.savedAgents}
          models={launcher.models}
          defaults={launcher.defaults}
          mode={firstProject && !chosenAgent ? "task" : "chat"}
          defaultProject={firstProject?.id ?? null}
          defaultSavedAgent={chosenAgent?.id ?? null}
          defaultWorkspace={place}
          starting={launcher.starting}
          startStep={startStep && startWorkStepLabel(startStep)}
          onStart={(draft) => void launcher.start(draft)}
        />
      )}
    </>
  );
}
