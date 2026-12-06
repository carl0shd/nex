import { useState } from "react";
import { ColorSwatches } from "@/components/atoms/color-swatches";
import { IconPicker } from "@/components/atoms/icon-picker";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import type { AgentIconName } from "@native/saved-agents/agent-looks";
import { AGENT_ICONS, AGENT_SWATCHES } from "@/lib/agent-looks";

export function AgentLookPicker({
  icon,
  color,
  onChange,
}: {
  icon: AgentIconName;
  color: string;
  onChange: (look: { icon: AgentIconName; color: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      strategy="fixed"
      trigger={
        <button
          type="button"
          aria-label="Icon and color"
          aria-expanded={open}
          onClick={() => setOpen((next) => !next)}
          className="interactive press cursor-pointer rounded-[9px] select-none"
        >
          <SavedAgentTile icon={icon} color={color} size={30} />
        </button>
      }
    >
      <div
        role="dialog"
        aria-label="Agent look"
        className="enter-pop flex w-[244px] flex-col gap-3 rounded-menu bg-surface-raised p-3 shadow-overlay"
      >
        <span className="text-xs text-ink-3">Color</span>
        <ColorSwatches
          value={color}
          onChange={(next) => onChange({ icon, color: next })}
          swatches={AGENT_SWATCHES}
          size="sm"
        />
        <span className="text-xs text-ink-3">Icon</span>
        <IconPicker
          icons={AGENT_ICONS}
          value={icon}
          onChange={(next) => onChange({ icon: next, color })}
          size="sm"
        />
      </div>
    </AnchoredPopover>
  );
}
