import { AGENT_ICONS, agentColor, agentIconName } from "@/lib/agent-looks";
import { cn } from "@/lib/utils";

type TileSize = 16 | 18 | 22 | 30;

const SIZE: Record<TileSize, { tile: string; glyph: number }> = {
  16: { tile: "size-4 rounded-[4px]", glyph: 10 },
  18: { tile: "size-[18px] rounded-[5px]", glyph: 11 },
  22: { tile: "size-[22px] rounded-chip", glyph: 13 },
  30: { tile: "size-[30px] rounded-[9px]", glyph: 16 },
};

export function SavedAgentTile({
  icon,
  color,
  size = 16,
  className,
}: {
  icon: string | null | undefined;
  color: string | null | undefined;
  size?: TileSize;
  className?: string;
}) {
  const Icon = AGENT_ICONS[agentIconName(icon)];
  const { tile, glyph } = SIZE[size];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center bg-elevated shadow-[inset_0_0_0_1px_var(--line-chip)]",
        tile,
        className,
      )}
      style={{ color: agentColor(color) }}
    >
      <Icon width={glyph} height={glyph} strokeWidth={2} aria-hidden />
    </span>
  );
}
