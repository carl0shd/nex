import type { Workspace } from "@native/db/types";
import type { WorkspaceMark } from "@/components/sidebar/types";
import { workspaceIcon } from "@/lib/workspace-icons";
import { workspaceImageUrl } from "@/lib/workspace-image";

export function workspaceMark(workspace: Workspace): WorkspaceMark {
  return {
    id: workspace.id,
    name: workspace.name,
    color: workspace.color,
    image: workspaceImageUrl(workspace.customImage),
    icon: workspaceIcon(workspace.icon),
    ...(workspace.kind === "personal" && { personal: true }),
  };
}
