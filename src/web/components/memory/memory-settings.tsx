import type { ReactNode } from "react";
import { Folder, FolderOpen } from "lucide-react";
import type { MemoryState } from "@native/memory/types";
import { Button } from "@/components/atoms/button";
import { HoverSwap } from "@/components/atoms/hover-swap";
import { SegmentedControl } from "@/components/atoms/segmented-control";
import { Spinner } from "@/components/atoms/spinner";
import { Switch } from "@/components/atoms/switch";
import { SettingRow, SettingsCard } from "@/components/primitives/setting-row";
import { countLabel } from "@/lib/memory-journal";

export interface MemoryScopeItem {
  id: string;
  name: string;
  context?: string;
  badge?: ReactNode;
  count: number | null;
  busy: boolean;
}

export interface MemorySettingsView {
  state: MemoryState;
  setupDetail: string | null;
  error: string | null;
  personalCount: number | null;
  ownMemory: boolean;
  workspaces: readonly MemoryScopeItem[];
  projects: readonly MemoryScopeItem[];
}

export interface MemorySettingsActions {
  onEnabledChange: (enabled: boolean) => void;
  onRetry: () => void;
  onOpenPersonal: () => void;
  onOwnMemoryChange: (on: boolean) => void;
  onWorkspaceChange: (id: string, on: boolean) => void;
  onProjectChange: (id: string, on: boolean) => void;
}

const OWN_OPTIONS = ["off", "on"] as const;
const OWN_LABELS = { off: "Off", on: "On" };

function Count({ count }: { count: number }) {
  return (
    <span className="text-xs whitespace-nowrap text-ink-3 tabular-nums">{countLabel(count)}</span>
  );
}

function ScopeAction({
  item,
  onChange,
}: {
  item: MemoryScopeItem;
  onChange: (on: boolean) => void;
}) {
  if (item.busy) return <Spinner className="mr-1 size-3 text-ink-3" />;
  if (item.count === null) {
    return (
      <Button variant="quiet" size="sm" className="-mr-2.5" onClick={() => onChange(true)}>
        Turn on
      </Button>
    );
  }
  return (
    <HoverSwap
      rest={<Count count={item.count} />}
      hover={
        <Button variant="quiet" size="sm" className="-mr-2.5" onClick={() => onChange(false)}>
          Turn off
        </Button>
      }
    />
  );
}

function ScopeRow({ item, onChange }: { item: MemoryScopeItem; onChange: (on: boolean) => void }) {
  return (
    <div className="hover-swap-host flex h-11 items-center gap-3 px-4">
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        {item.badge ?? (
          <Folder width={14} height={14} strokeWidth={2} className="shrink-0 text-ink-4" />
        )}
        <span className="min-w-0 truncate text-sm text-ink-2" title={item.name}>
          {item.name}
        </span>
        {item.context && (
          <>
            <span className="-mx-1 shrink-0 text-xs text-ink-5">·</span>
            <span className="max-w-[40%] shrink-0 truncate text-xs text-ink-4" title={item.context}>
              {item.context}
            </span>
          </>
        )}
      </span>
      <span className="flex h-7 shrink-0 items-center">
        <ScopeAction item={item} onChange={onChange} />
      </span>
    </div>
  );
}

function SetupRow({
  view,
  onEnabledChange,
  onRetry,
}: {
  view: MemorySettingsView;
} & Pick<MemorySettingsActions, "onEnabledChange" | "onRetry">) {
  if (view.state === "installing") {
    return (
      <SettingRow
        label="Setting up memory"
        description={view.setupDetail ?? "Getting memory ready on this Mac…"}
        control={<Spinner className="size-3.5 text-ink-3" />}
      />
    );
  }
  if (view.state === "failed" || view.state === "missing") {
    return (
      <SettingRow
        label={
          view.state === "failed" ? "Memory couldn’t be set up" : "Memory needs setting up again"
        }
        description={view.error ?? "Nex will download it again and keep the memories you have."}
        control={
          <>
            <Button variant="quiet" size="sm" onClick={() => onEnabledChange(false)}>
              Turn off
            </Button>
            <Button size="sm" onClick={onRetry}>
              Try again
            </Button>
          </>
        }
      />
    );
  }
  return (
    <SettingRow
      label="Memory"
      description={
        view.state === "off"
          ? "Claude remembers what it learns across your tasks and chats. Memories stay on this Mac; search downloads about 250 MB the first time."
          : undefined
      }
      control={
        <Switch label="Memory" checked={view.state === "ready"} onChange={onEnabledChange} />
      }
    />
  );
}

export function MemorySettings({
  view,
  actions,
}: {
  view: MemorySettingsView;
  actions: MemorySettingsActions;
}) {
  const ready = view.state === "ready";
  return (
    <div className="flex flex-col gap-6">
      <SettingsCard>
        <SetupRow view={view} onEnabledChange={actions.onEnabledChange} onRetry={actions.onRetry} />
        {ready && (
          <SettingRow
            label="Personal memory"
            control={
              <>
                {view.personalCount !== null && <Count count={view.personalCount} />}
                <Button
                  variant="quiet"
                  size="sm"
                  className="-mr-2.5"
                  onClick={actions.onOpenPersonal}
                >
                  <FolderOpen width={12} height={12} strokeWidth={2} />
                  Open in Finder
                </Button>
              </>
            }
          />
        )}
        {ready && (
          <SettingRow
            label="Claude’s own memory"
            control={
              <SegmentedControl
                options={OWN_OPTIONS}
                labels={OWN_LABELS}
                value={view.ownMemory ? "on" : "off"}
                onChange={(value) => actions.onOwnMemoryChange(value === "on")}
              />
            }
          />
        )}
      </SettingsCard>

      {ready && view.workspaces.length > 0 && (
        <SettingsCard label="Workspaces">
          {view.workspaces.map((item) => (
            <ScopeRow
              key={item.id}
              item={item}
              onChange={(on) => actions.onWorkspaceChange(item.id, on)}
            />
          ))}
        </SettingsCard>
      )}

      {ready && view.projects.length > 0 && (
        <SettingsCard label="Projects">
          {view.projects.map((item) => (
            <ScopeRow
              key={item.id}
              item={item}
              onChange={(on) => actions.onProjectChange(item.id, on)}
            />
          ))}
        </SettingsCard>
      )}
    </div>
  );
}
