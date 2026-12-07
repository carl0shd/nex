import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { FilterChip } from "@/components/atoms/filter-chip";
import { SearchField } from "@/components/atoms/search-field";
import { Expand } from "@/components/atoms/expand";
import { AgentHomeRow, HomeRow, QuietRunsRow } from "@/components/mobile/home-row";
import { BottomSheet } from "@/components/primitives/bottom-sheet";
import GlideMenu from "@/components/primitives/glide-menu";
import { Menu, MenuItem } from "@/components/primitives/menu";
import type { SidebarAgent, SidebarEntry, WorkspaceMark } from "@/components/sidebar/types";
import type {
  FilterCounts,
  MobileFilter,
  MobileHome as HomeSections,
  RowMeta,
} from "@/lib/mobile-home";
import { cn } from "@/lib/utils";

const FILTERS: { value: MobileFilter; label: string; counted: boolean }[] = [
  { value: "all", label: "All", counted: true },
  { value: "tasks", label: "Tasks", counted: true },
  { value: "chats", label: "Chats", counted: true },
  { value: "agents", label: "Agents", counted: false },
];

const ALL_WORKSPACES = "All workspaces";

function Section({
  label,
  count,
  tone = "neutral",
  children,
}: {
  label: string;
  count: number;
  tone?: "neutral" | "orange";
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="flex flex-col gap-1 pt-4">
      <h2 className="flex items-center gap-1.5 px-3 text-sm font-medium text-ink-3">
        {label}
        <span className={cn("tabular-nums", tone === "orange" ? "text-orange" : "text-ink-5")}>
          {count}
        </span>
      </h2>
      {children}
    </section>
  );
}

function EntryRows({
  entries,
  metaFor,
  onOpen,
}: {
  entries: readonly SidebarEntry[];
  metaFor: (entry: SidebarEntry) => RowMeta;
  onOpen: (id: string) => void;
}) {
  return (
    <GlideMenu className="flex flex-col" highlightClassName="inset-x-0 rounded-field bg-hover">
      {entries.map((entry) => (
        <HomeRow
          key={entry.id}
          title={entry.title}
          status={entry.status}
          meta={metaFor(entry)}
          agent={entry.agent}
          onOpen={() => onOpen(entry.id)}
        />
      ))}
    </GlideMenu>
  );
}

function AgentEntry({
  agent,
  metaFor,
  onOpen,
  onStart,
}: {
  agent: SidebarAgent;
  metaFor: (entry: SidebarEntry) => RowMeta;
  onOpen: (id: string) => void;
  onStart: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AgentHomeRow agent={agent} running={agent.running} onOpen={onStart} />
      {agent.quiet.length > 0 && (
        <>
          <QuietRunsRow
            count={agent.quiet.length}
            open={open}
            onToggle={() => setOpen((shown) => !shown)}
          />
          <Expand open={open}>
            <div className="flex flex-col pl-6">
              {agent.quiet.map((run) => (
                <HomeRow
                  key={run.id}
                  title={run.title}
                  status={run.status}
                  meta={metaFor(run)}
                  onOpen={() => onOpen(run.id)}
                />
              ))}
            </div>
          </Expand>
        </>
      )}
    </>
  );
}

export function WorkspaceSheet({
  open,
  onOpenChange,
  workspaces,
  selected,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaces: readonly WorkspaceMark[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const pick = (id: string | null) => {
    onSelect(id);
    onOpenChange(false);
  };
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Workspaces">
      <Menu>
        <MenuItem checked={selected === null} onSelect={() => pick(null)}>
          {ALL_WORKSPACES}
        </MenuItem>
        {workspaces.map((workspace) => (
          <MenuItem
            key={workspace.id}
            checked={selected === workspace.id}
            onSelect={() => pick(workspace.id)}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <WorkspaceMonogram workspace={workspace} size="sm" />
              <span className="truncate" title={workspace.name}>
                {workspace.name}
              </span>
            </span>
          </MenuItem>
        ))}
      </Menu>
    </BottomSheet>
  );
}

export function MobileHome({
  workspace,
  onPickWorkspace,
  query,
  onQueryChange,
  filter,
  counts,
  onFilterChange,
  home,
  loaded,
  metaFor,
  onOpen,
  onStartAgent,
  banner,
  notice,
  composer,
}: {
  workspace: WorkspaceMark | null;
  onPickWorkspace: () => void;
  query: string;
  onQueryChange: (query: string) => void;
  filter: MobileFilter;
  counts: FilterCounts;
  onFilterChange: (filter: MobileFilter) => void;
  home: HomeSections;
  loaded: boolean;
  metaFor: (entry: SidebarEntry) => RowMeta;
  onOpen: (id: string) => void;
  onStartAgent: (id: string) => void;
  banner?: ReactNode;
  notice?: ReactNode;
  composer: ReactNode;
}) {
  const empty =
    loaded &&
    home.needsYou.length + home.tasks.length + home.chats.length + home.agents.length === 0;
  return (
    <div className="flex h-full flex-col pt-(--safe-top) pb-(--keyboard-inset)">
      {banner}
      <header className="flex min-h-12 items-center px-3 pt-1">
        <button
          type="button"
          onClick={onPickWorkspace}
          className="interactive press flex min-w-0 cursor-pointer items-center gap-2 rounded-field px-2 py-1.5 select-none hover:bg-hover"
        >
          {workspace && <WorkspaceMonogram workspace={workspace} size="md" />}
          <span
            className="truncate text-xl font-semibold tracking-[-0.01em] text-ink"
            title={workspace?.name ?? ALL_WORKSPACES}
          >
            {workspace?.name ?? ALL_WORKSPACES}
          </span>
          <ChevronDown width={16} height={16} strokeWidth={2.25} className="shrink-0 text-ink-4" />
        </button>
      </header>
      <div className="px-4 pt-2">
        <SearchField
          value={query}
          onChange={onQueryChange}
          placeholder="Search tasks and chats"
          className="h-11"
        />
      </div>
      <div className="flex shrink-0 gap-2 overflow-x-auto px-4 pt-3 pb-1 [scrollbar-width:none]">
        {FILTERS.map((item) => (
          <FilterChip
            key={item.value}
            label={item.label}
            count={item.counted ? counts[item.value] : undefined}
            active={filter === item.value}
            onClick={() => onFilterChange(item.value)}
          />
        ))}
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        {notice}
        {home.needsYou.length > 0 && (
          <Section label="Needs you" count={home.needsYou.length} tone="orange">
            <div className="rounded-panel bg-surface shadow-[0_0_0_1px_var(--ring-waiting)]">
              <EntryRows entries={home.needsYou} metaFor={metaFor} onOpen={onOpen} />
            </div>
          </Section>
        )}
        <Section label="Tasks" count={home.tasks.length}>
          <EntryRows entries={home.tasks} metaFor={metaFor} onOpen={onOpen} />
        </Section>
        <Section label="Chats" count={home.chats.length}>
          <EntryRows entries={home.chats} metaFor={metaFor} onOpen={onOpen} />
        </Section>
        <Section label="Agents" count={home.agents.length}>
          <GlideMenu
            className="flex flex-col"
            highlightClassName="inset-x-0 rounded-field bg-hover"
          >
            {home.agents.map((agent) => (
              <AgentEntry
                key={agent.id}
                agent={agent}
                metaFor={metaFor}
                onOpen={onOpen}
                onStart={() => onStartAgent(agent.id)}
              />
            ))}
          </GlideMenu>
        </Section>
        {empty && (
          <p className="px-3 pt-10 text-center text-md text-ink-3">
            {query ? `Nothing matches “${query}”.` : "Nothing here yet."}
          </p>
        )}
      </main>
      <div className="shrink-0 px-3 pt-2 pb-[max(12px,var(--safe-bottom))]">{composer}</div>
    </div>
  );
}
