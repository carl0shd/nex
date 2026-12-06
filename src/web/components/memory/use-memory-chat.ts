import { useCallback } from "react";
import type { MemoryHit } from "@native/memory/types";
import { memoryChatPlace } from "@/lib/memory-chat";
import { notifyCompact } from "@/lib/notify";
import { sessionPlace } from "@/lib/session-place";
import { useMemoryStore } from "@/stores/memory.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export interface MemoryChat {
  title: string;
  prompt: string;
  hit: Pick<MemoryHit, "brain" | "source"> | null;
}

export function useMemoryChat(): (chat: MemoryChat) => void {
  const startChat = useWorkspaceStore((s) => s.startChat);
  return useCallback(
    ({ title, prompt, hit }) => {
      const { workspaces, personalWorkspace, projects, generalProjects, sessions, activeTaskId } =
        useWorkspaceStore.getState();
      const active = sessions.find((session) => session.id === activeTaskId);
      const activePlace = active
        ? sessionPlace(active, { workspaces, personalWorkspace, projects, generalProjects })
        : null;
      const place = memoryChatPlace(hit, {
        status: useMemoryStore.getState().status,
        projects,
        workspaces,
        preferredWorkspaceId: activePlace?.workspace.id ?? null,
      });
      if (!place) {
        notifyCompact({ tone: "red", title: "Add a workspace first" });
        return;
      }
      void startChat({ ...place, title, prompt }).catch(() =>
        notifyCompact({ tone: "red", title: "Couldn’t start the chat" }),
      );
    },
    [startChat],
  );
}
