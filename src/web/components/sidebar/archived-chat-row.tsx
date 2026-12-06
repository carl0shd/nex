import { useState, type ReactNode } from "react";
import { FolderOpen, RotateCcw, Trash2 } from "lucide-react";
import { HoverSwap } from "@/components/atoms/hover-swap";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import { SidebarAction } from "@/components/sidebar/section-label";
import type { ArchivedChat } from "@/components/sidebar/types";

export function ArchivedChatRow({
  chat,
  badge,
  onReopen,
  onOpenFolder,
  onDelete,
}: {
  chat: ArchivedChat;
  badge?: ReactNode;
  onReopen: () => void;
  onOpenFolder: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const run = (action: () => void) => () => {
    setMenuOpen(false);
    action();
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
            onClick={onReopen}
            title={`Reopen ${chat.title}`}
            className="interactive press-wide flex h-full min-w-0 flex-1 cursor-pointer items-center pl-2 text-left select-none"
          >
            <span title={chat.title} className="truncate text-sm text-ink-4">
              {chat.title}
            </span>
          </button>
          <HoverSwap
            pinned={menuOpen}
            rest={<span className="flex items-center pr-1">{badge}</span>}
            hover={
              <SidebarAction
                aria-label={`Open ${chat.title} in Finder`}
                title="Open in Finder"
                onClick={onOpenFolder}
              >
                <FolderOpen width={12} height={12} strokeWidth={2.25} />
              </SidebarAction>
            }
          />
        </div>
      }
    >
      <Menu width={200}>
        <MenuItem icon={RotateCcw} onSelect={run(onReopen)}>
          Reopen
        </MenuItem>
        <MenuItem icon={FolderOpen} onSelect={run(onOpenFolder)}>
          Open in Finder
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={Trash2} danger onSelect={run(onDelete)}>
          Delete chat
        </MenuItem>
      </Menu>
    </AnchoredPopover>
  );
}
