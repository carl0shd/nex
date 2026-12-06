import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Ellipsis, MessageSquarePlus, PenLine, Trash2 } from "lucide-react";
import { HoverSwap } from "@/components/atoms/hover-swap";
import { StatusDot } from "@/components/atoms/status-dot";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { SidebarAction } from "@/components/sidebar/section-label";
import type { SidebarAgent } from "@/components/sidebar/types";

export function AgentRow({
  agent,
  badge,
  onOpen,
  onEdit,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  agent: SidebarAgent;
  badge?: ReactNode;
  onOpen?: () => void;
  onEdit?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const run = (action?: () => void) => () => {
    setMenuOpen(false);
    action?.();
  };
  return (
    <AnchoredPopover
      open={menuOpen}
      onOpenChange={setMenuOpen}
      align="end"
      side="bottom"
      strategy="fixed"
      trigger={
        <div
          data-menu-row
          onContextMenu={(event) => {
            event.preventDefault();
            setMenuOpen(true);
          }}
          className="hover-swap-host relative flex h-[30px] w-full items-center rounded-control pr-1"
        >
          <button
            type="button"
            onClick={onOpen}
            title={`New chat with ${agent.name}`}
            className="interactive press-wide flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 pl-2 text-left select-none"
          >
            <SavedAgentTile icon={agent.icon} color={agent.color} size={18} />
            <span title={agent.name} className="truncate text-sm text-ink-2">
              {agent.name}
            </span>
          </button>
          <HoverSwap
            pinned={menuOpen}
            rest={
              <span className="flex items-center gap-2.5 pr-1">
                {agent.running && <StatusDot tone="green" />}
                {badge}
              </span>
            }
            hover={
              <SidebarAction
                aria-label={`${agent.name} actions`}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <Ellipsis width={12} height={12} strokeWidth={2.25} />
              </SidebarAction>
            }
          />
        </div>
      }
    >
      <Menu width={200}>
        <MenuItem icon={MessageSquarePlus} onSelect={run(onOpen)}>
          New chat
        </MenuItem>
        {onEdit && (
          <MenuItem icon={PenLine} onSelect={run(onEdit)}>
            Edit agent
          </MenuItem>
        )}
        {onMoveUp && (
          <MenuItem icon={ArrowUp} onSelect={run(onMoveUp)}>
            Move up
          </MenuItem>
        )}
        {onMoveDown && (
          <MenuItem icon={ArrowDown} onSelect={run(onMoveDown)}>
            Move down
          </MenuItem>
        )}
        {onDelete && (
          <>
            <MenuSeparator />
            <MenuItem icon={Trash2} danger onSelect={run(onDelete)}>
              Delete
            </MenuItem>
          </>
        )}
      </Menu>
    </AnchoredPopover>
  );
}
