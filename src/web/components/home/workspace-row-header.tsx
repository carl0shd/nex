import type { ReactNode } from "react";
import { Monogram } from "@/components/atoms/entity-chip";
import { GlassPill } from "@/components/home/agent-strip";
import type { SidebarWorkspace } from "@/components/sidebar/types";

export function WorkspaceRowHeader({
  workspace,
  summary,
}: {
  workspace: Pick<SidebarWorkspace, "name" | "color" | "image" | "icon">;
  summary: ReactNode;
}) {
  return (
    <GlassPill className="pl-1.5">
      <Monogram color={workspace.color} image={workspace.image} icon={workspace.icon}>
        {workspace.name[0]}
      </Monogram>
      <span title={workspace.name} className="max-w-[240px] truncate text-xs font-medium text-ink">
        {workspace.name}
      </span>
      {summary}
    </GlassPill>
  );
}
