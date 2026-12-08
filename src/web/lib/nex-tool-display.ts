import type { PermissionPrompt, ToolDetail, ToolDisplay } from "@/lib/tool-display";
import type { ToolCall } from "@/lib/transcript";
import type { NexView } from "@native/nex-mcp/types";

const NEX_PREFIX = "mcp__nex__";
const DENIED = /^The user (denied|declined|doesn't want to proceed)/;
const ESC = String.fromCharCode(27);
const ANSI = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, "g");
const OUTPUT_LINES = 8;
const CREATED_BRANCH = /^Created (\S+) from (\S+) in /;
const ENVIRONMENT_STARTS = "Its environment starts too.";

interface NexRow {
  verb: string;
  running: string;
  failed: string;
  target?: string;
  aside?: string;
  tag?: string;
  muted?: boolean;
  output?: boolean;
}

const VIEW_LABELS: Record<NexView, string> = {
  agent: "the conversation",
  changes: "Changes",
  files: "Files",
  browser: "Browser",
  shell: "Shell",
  notes: "Notes",
};

const ENV_ACTIONS: Record<string, [string, string, string]> = {
  start: ["Started the environment", "Starting the environment", "Start the environment"],
  pause: ["Paused the environment", "Pausing the environment", "Pause the environment"],
  resume: ["Resumed the environment", "Resuming the environment", "Resume the environment"],
  restart: ["Restarted the environment", "Restarting the environment", "Restart the environment"],
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function firstLine(value: string, max = 72): string {
  const line = value.trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function shortPath(path: string, cwd: string): string {
  return cwd && path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path;
}

const row = (
  [verb, running, failed]: [string, string, string],
  extra: Partial<NexRow> = {},
): NexRow => ({ verb, running, failed, ...extra });

const quoted = (result: string | undefined, prefix: string) =>
  result?.match(new RegExp(`^${prefix} "(.+?)"`))?.[1];

function rowFor(
  tool: string,
  input: Record<string, unknown>,
  cwd: string,
  result?: string,
): NexRow | null {
  switch (tool) {
    case "show": {
      const view = text(input.view) as NexView;
      const label = VIEW_LABELS[view] ?? view;
      return row(["Showed", "Showing", "Show"], {
        target: label,
        aside: view === "agent" ? undefined : "in the panel",
      });
    }
    case "open_file": {
      const line = typeof input.line === "number" ? input.line : null;
      return row(["Showed", "Showing", "Show"], {
        target: shortPath(text(input.path), cwd),
        aside: "in the panel",
        tag: line ? `L${line}` : undefined,
      });
    }
    case "task_info":
      return row(["Read the task details", "Reading the task details", "Read the task details"], {
        muted: true,
      });
    case "set_title":
      return row(["Renamed to", "Renaming to", "Rename to"], { target: text(input.title) });
    case "notes_read":
      return row(["Read the notes", "Reading the notes", "Read the notes"], { muted: true });
    case "notes_write":
      return row(["Wrote the notes", "Writing the notes", "Write the notes"], {
        target: firstLine(text(input.text)),
      });
    case "notes_edit":
      return row(["Edited the notes", "Editing the notes", "Edit the notes"], {
        target: firstLine(text(input.new_text)) || undefined,
      });
    case "notes_append":
      return row(["Added to the notes", "Adding to the notes", "Add to the notes"], {
        target: firstLine(text(input.text)),
      });
    case "notify":
      return row(["Notified you", "Notifying you", "Notify you"], {
        target: firstLine(text(input.message)),
      });
    case "start_branch": {
      const created = result?.match(CREATED_BRANCH);
      const base = created?.[2] ?? text(input.base);
      return row(["Started", "Starting", "Start"], {
        target: created?.[1] ?? text(input.branch),
        aside: base ? `from ${base}` : undefined,
      });
    }
    case "handoff":
      return row(["Handed off to a new task", "Handing off to a new task", "Hand off to a task"], {
        target: text(input.title),
        aside: text(input.project) ? `in ${text(input.project)}` : undefined,
      });
    case "env_status":
      return row(["Checked the environment", "Checking the environment", "Check the environment"], {
        muted: true,
      });
    case "env_control": {
      const service = text(input.service);
      if (text(input.action) === "restart" && service) {
        return row(["Restarted", "Restarting", "Restart"], { target: service });
      }
      return row(ENV_ACTIONS[text(input.action)] ?? ENV_ACTIONS.start);
    }
    case "env_logs":
      return row(["Read the logs of", "Reading the logs of", "Read the logs of"], {
        target: text(input.service),
        output: true,
      });
    case "commands":
      return row(["Listed quick commands", "Listing quick commands", "List quick commands"], {
        muted: true,
      });
    case "run_command":
      return row(["Started", "Starting", "Start"], { target: text(input.name), output: true });
    case "stop_command":
      return row(["Stopped", "Stopping", "Stop"], { target: text(input.name) });
    case "command_output":
    case "shell_read":
      return row(["Read the output of", "Reading the output of", "Read the output of"], {
        target: text(input.name),
        output: true,
      });
    case "shells":
      return row(["Listed shells", "Listing shells", "List shells"], { muted: true });
    case "shell_open": {
      const command = firstLine(text(input.command), 60);
      return row(["Opened", "Opening", "Open"], {
        target: text(input.name) || "a shell",
        aside: command ? `running ${command}` : undefined,
        output: true,
      });
    }
    case "shell_send": {
      const shell = `in ${text(input.name)}`;
      const typed = firstLine(text(input.text), 48);
      return typed
        ? row(["Typed", "Typing", "Type"], { target: typed, aside: shell, output: true })
        : row(["Pressed", "Pressing", "Press"], {
            target: text(input.key),
            aside: shell,
            output: true,
          });
    }
    case "shell_close":
      return row(["Closed", "Closing", "Close"], { target: text(input.name) });
    case "changes":
      return row(["Listed the changes", "Listing the changes", "List the changes"], {
        muted: true,
        output: true,
      });
    case "changes_diff": {
      const path = shortPath(text(input.path), cwd);
      return path
        ? row(["Read the diff of", "Reading the diff of", "Read the diff of"], { target: path })
        : row(["Read the diff", "Reading the diff", "Read the diff"], { muted: true });
    }
    case "browser_open":
      return row(["Opened", "Opening", "Open"], {
        target: hostOf(text(input.url)),
        aside: "in the browser",
      });
    case "browser_read":
      return row(["Read", "Reading", "Read"], {
        target: result?.split(" — ")[0] || "the page",
        muted: true,
      });
    case "browser_html":
      return row(["Read the page's HTML", "Reading the page's HTML", "Read the page's HTML"], {
        target: text(input.selector) || undefined,
        muted: true,
      });
    case "browser_eval":
      return text(input.description)
        ? row(["Checked", "Checking", "Check"], {
            target: firstLine(text(input.description), 60),
            aside: "on the page",
            output: true,
          })
        : row(["Ran a script", "Running a script", "Run a script"], {
            aside: "on the page",
            output: true,
          });
    case "browser_click": {
      const label = quoted(result, "Clicked");
      return label
        ? row(["Clicked", "Clicking", "Click"], { target: label })
        : row(["Clicked on the page", "Clicking on the page", "Click on the page"]);
    }
    case "browser_type": {
      const field = quoted(result, "Typed into");
      return row(["Typed", "Typing", "Type"], {
        target: firstLine(text(input.text), 48),
        aside: field ? `in ${field}` : "on the page",
      });
    }
    case "browser_key":
      return row(["Pressed", "Pressing", "Press"], {
        target: text(input.key),
        aside: "on the page",
      });
    case "browser_scroll":
      return row(["Scrolled the page", "Scrolling the page", "Scroll the page"], { muted: true });
    case "browser_screenshot":
      return row(["Took a screenshot", "Taking a screenshot", "Take a screenshot"], {
        aside: "of the page",
      });
    case "browser_console":
      return row(["Read the console", "Reading the console", "Read the console"], {
        muted: true,
        output: true,
      });
    case "agents":
      return row(["Listed agents", "Listing agents", "List agents"], { muted: true });
    case "agent_run":
      return row(["Started", "Starting", "Start"], {
        target: text(input.agent),
        aside: firstLine(text(input.message), 60) || undefined,
      });
    case "agent_message":
      return row(["Messaged an agent", "Messaging an agent", "Message an agent"], {
        target: firstLine(text(input.message)),
      });
    case "agent_status":
      return row(["Checked on an agent", "Checking on an agent", "Check on an agent"], {
        muted: true,
      });
    case "agent_draft": {
      const fields = (input.fields ?? input) as Record<string, unknown>;
      return row(["Drafted an agent", "Drafting an agent", "Draft an agent"], {
        target: text(fields.name),
      });
    }
    default:
      return null;
  }
}

function outputDetail(raw: string): ToolDetail | undefined {
  const lines = raw.replace(ANSI, "").replace(/\s+$/, "").split("\n");
  if (lines.length < 2) return undefined;
  return {
    kind: "output",
    lines: lines.map((line) => ({ text: line })),
    hidden: Math.max(0, lines.length - OUTPUT_LINES),
  };
}

export const nexToolOf = (name: string): string | null =>
  name.startsWith(NEX_PREFIX) ? name.slice(NEX_PREFIX.length) : null;

export function describeNexTool(call: ToolCall, cwd: string): ToolDisplay | null {
  const tool = nexToolOf(call.name);
  const nex = tool ? rowFor(tool, call.input, cwd, call.result?.text) : null;
  if (!nex) return null;
  const { result } = call;
  const base: ToolDisplay = {
    icon: "nex",
    tone: "muted",
    muted: nex.muted,
    verb: nex.verb,
    runningVerb: nex.running,
    target: nex.target ?? "",
    aside: nex.aside,
    tag: nex.tag,
    prose: true,
    openByDefault: false,
  };
  if (result?.isError && DENIED.test(result.text)) {
    return {
      ...base,
      icon: "denied",
      muted: true,
      verb: "Denied",
      aside: undefined,
      meta: "by you",
      metaTone: "muted",
    };
  }
  if (result?.isError) {
    return {
      ...base,
      tone: "red",
      muted: false,
      verb: nex.failed,
      meta: firstLine(result.text, 48),
      metaTone: "red",
    };
  }
  const image = tool === "browser_screenshot" ? result?.images?.[0] : undefined;
  if (image) return { ...base, detail: { kind: "image", src: image }, openByDefault: true };
  return { ...base, detail: nex.output && result ? outputDetail(result.text) : undefined };
}

const ALWAYS_SHELLS = "Always allow shells here";

function shellPrompt(tool: string, input: Record<string, unknown>): PermissionPrompt | null {
  const name = text(input.name);
  switch (tool) {
    case "shell_open":
      return {
        title: "Claude wants to run a command in a new shell",
        subject: text(input.command),
        alwaysLabel: ALWAYS_SHELLS,
      };
    case "shell_send":
      return text(input.text)
        ? {
            title: `Claude wants to type in ${name}`,
            subject: text(input.text),
            alwaysLabel: ALWAYS_SHELLS,
          }
        : {
            title: `Claude wants to press ${text(input.key)} in ${name}`,
            subject: name,
            alwaysLabel: ALWAYS_SHELLS,
          };
    case "shell_close":
      return { title: `Claude wants to close ${name}`, subject: name, alwaysLabel: ALWAYS_SHELLS };
    default:
      return null;
  }
}

export function nexPermissionPrompt(
  tool: string,
  input: Record<string, unknown>,
  cwd: string,
): PermissionPrompt | null {
  const name = nexToolOf(tool);
  if (name === "handoff") {
    return {
      title: "Claude wants to hand this conversation off to a new task",
      subject: [text(input.title), text(input.project)].filter(Boolean).join(" · "),
      alwaysLabel: "Always allow",
    };
  }
  if (name === "start_branch") {
    const branch = text(input.branch);
    const base = text(input.base);
    const body = [text(input.reason), input.environment === true ? ENVIRONMENT_STARTS : ""];
    return {
      title: base ? `Start ${branch} from ${base}` : `Start ${branch}`,
      subject: "",
      body: body.filter(Boolean),
      alwaysLabel: "Always allow",
    };
  }
  const shell = name ? shellPrompt(name, input) : null;
  if (shell) return shell;
  const nex = name ? rowFor(name, input, cwd) : null;
  if (!nex) return null;
  return {
    title: `Claude wants to ${nex.failed.charAt(0).toLowerCase()}${nex.failed.slice(1)}`,
    subject: nex.target ?? "",
    alwaysLabel: "Always allow",
  };
}
