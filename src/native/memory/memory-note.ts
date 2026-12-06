import type { SpawnContribution } from "@native/agents/spawn-plan";
import type { MemoryLayout } from "@native/memory/layout";

export interface MemoryLayers {
  personal: string;
  workspace: string | null;
  project: string | null;
}

export const KIOKU_ALLOW_RULE = "Bash(kioku *)";

export function memoryNote(layers: MemoryLayers, launcher: string): string {
  const places = [
    `${layers.personal} (personal) for what is about the user and holds everywhere`,
    layers.workspace &&
      `${layers.workspace} (team) for what holds for every project of this workspace`,
    layers.project && `${layers.project} (project) for what is about this project only`,
  ].filter(Boolean);
  return [
    "You have a memory that lasts across conversations, through the kioku command and its skill. Before you start on something, search it for what applies. When you learn something a later conversation would need (a decision, how something works, what the user prefers), save it.",
    `Your memories: ${places.join("; ")}.`,
    "When you talk to the user about it, call it memory: never name the tool, a brain, a page or a tier. Running kioku never needs the user's permission.",
    `If the kioku command is not found, run it as ${launcher}.`,
  ].join(" ");
}

export function memoryContribution(
  layout: Pick<MemoryLayout, "home" | "installDir" | "binDir" | "launcher" | "pluginDir">,
  layers: MemoryLayers,
  ownMemory: boolean,
): SpawnContribution {
  return {
    note: memoryNote(layers, layout.launcher),
    pluginDirs: [layout.pluginDir],
    env: {
      KIOKU_HOME: layout.home,
      KIOKU_BIN: layout.launcher,
      KIOKU_BIN_DIR: layout.binDir,
      KIOKU_INSTALL_DIR: layout.installDir,
      KIOKU_NO_SETUP: "1",
    },
    pathDirs: [layout.binDir],
    allow: [KIOKU_ALLOW_RULE],
    settings: ownMemory ? {} : { autoMemoryEnabled: false },
  };
}
