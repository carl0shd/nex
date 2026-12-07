import { describe, expect, it } from "vite-plus/test";
import { IPC } from "@native/ipc/channels";
import {
  checkCall,
  checkPhoneCall,
  eventAllowed,
  MOBILE_METHODS,
  mobileChannels,
  pushSubscription,
  senderEventAllowed,
  validateArgs,
  type GuardContext,
} from "./allowlist";
import {
  MOBILE_METHOD_NAMES,
  MOBILE_WATCH_METHODS,
  PHONE_METHOD_NAMES,
  PHONE_UNAVAILABLE,
} from "./bridge-methods";

const context: GuardContext = {
  sessionIds: new Set(["s1"]),
  terminalIds: new Set(["t1"]),
  projectIds: new Set(["p1"]),
  worktreePaths: new Set(["/Users/me/app/.worktrees/fix"]),
  projectPaths: new Set(["/Users/me/app"]),
  workspaceIds: new Set(["w1"]),
  agentIds: new Set(["a1"]),
  accountIds: new Set(["acc1"]),
  savedAgentIds: new Set(["sa1"]),
  permissionTools: new Map([
    ["perm-bash", "Bash"],
    ["perm-question", "AskUserQuestion"],
  ]),
  quickCommands: new Map([["s1", ["dev", "test"]]]),
  envServices: new Map([["s1", ["web", "db"]]]),
};

const NEVER_BRIDGED = [
  "ptyEnsure",
  "ptyWrite",
  "ptyResize",
  "ptyKill",
  "ptyGetSnapshot",
  "speech.available",
  "speech.start",
  "pickImage",
  "pickDirectory",
  "pickFiles",
  "pickAgentCommand",
  "openInFinder",
  "openWith",
  "openInVSCode",
  "openExternalUrl",
  "showWindow",
  "setDockBadge",
  "setZoomFactor",
  "playSound",
  "browserAttach",
  "browserDetach",
  "clearBrowsingData",
  "signInAccount",
  "reauthAccount",
  "finishSignIn",
  "installAgent",
  "cloneRepository",
  "cloneGithubRepo",
  "findLocalRepos",
  "createProject",
  "updateProject",
  "saveProjectEnvironment",
  "mcpAdd",
  "createAgent",
  "updateAgent",
  "createAgentAccount",
  "deleteWorkspace",
  "setupEnvironments",
  "uninstallEnvironments",
  "repairEnvironmentAddresses",
  "setOpenAtLogin",
  "setSetting",
  "viewTaskEnvironment",
  "getMobileStatus",
  "openMobilePairing",
  "closeMobilePairing",
  "removeMobileDevice",
  "pickFiles",
  "mcpAdd",
  "mcpRemove",
  "mcpSignIn",
  "switchAgentAccount",
  "discardWorktreeFile",
  "reorderSessions",
  "deleteChat",
  "browserScreenshot",
  "listClaudeSessions",
  "createSessionTerminal",
  "deleteTerminal",
];

const DESKTOP_CHANNELS = [
  IPC.PTY_WRITE,
  IPC.SPEECH_START,
  IPC.FINDER_OPEN,
  IPC.EXTERNAL_OPEN_URL,
  IPC.SETTINGS_SET,
  IPC.ENV_TASK_VIEW,
  IPC.MOBILE_STATUS,
  IPC.MOBILE_PAIRING_OPEN,
  IPC.MOBILE_DEVICE_REMOVE,
];

const argsOf = (checked: ReturnType<typeof checkCall>) =>
  "args" in checked ? checked.args : checked;

describe("phone allowlist", () => {
  it("maps every name to a real channel", () => {
    const channels = new Set<string>(Object.values(IPC));
    for (const channel of mobileChannels()) expect(channels.has(channel)).toBe(true);
    expect([...MOBILE_METHOD_NAMES].sort()).toEqual(Object.keys(MOBILE_METHODS).sort());
  });

  it("gives every watcher a stop channel", () => {
    for (const name of MOBILE_WATCH_METHODS) expect(MOBILE_METHODS[name].stop).toBeDefined();
  });

  it("never bridges what only makes sense on the Mac", () => {
    for (const name of NEVER_BRIDGED) {
      expect(Object.hasOwn(MOBILE_METHODS, name)).toBe(false);
      expect(checkCall(name, [], context)).toEqual({ error: PHONE_UNAVAILABLE });
    }
    const channels = new Set(mobileChannels());
    for (const channel of DESKTOP_CHANNELS) expect(channels.has(channel)).toBe(false);
  });

  it("refuses names from the prototype and arguments that aren't a list", () => {
    expect(checkCall("constructor", [], context)).toEqual({ error: PHONE_UNAVAILABLE });
    expect(checkCall("__proto__", [], context)).toEqual({ error: PHONE_UNAVAILABLE });
    expect(checkCall("getSessions", "x", context)).toEqual({ error: PHONE_UNAVAILABLE });
  });

  it("cuts arguments to the method's arity", () => {
    expect(checkCall("getSessions", ["extra"], context)).toEqual({
      spec: MOBILE_METHODS.getSessions,
      args: [],
    });
    expect(checkCall("getTerminalsBySession", ["s1", "more"], context)).toMatchObject({
      args: ["s1"],
    });
  });

  it("checks session, terminal and project ids", () => {
    expect(validateArgs("session", ["s1"], context)).toEqual(["s1"]);
    expect(validateArgs("session", ["s2"], context)).toHaveProperty("error");
    expect(validateArgs("session", [42], context)).toHaveProperty("error");
    expect(validateArgs("terminal", ["t1"], context)).toEqual(["t1"]);
    expect(validateArgs("terminal", ["s1"], context)).toHaveProperty("error");
    expect(validateArgs("project", ["p1"], context)).toEqual(["p1"]);
    expect(validateArgs("project", ["p2"], context)).toHaveProperty("error");
  });

  it("only accepts paths Nex already knows", () => {
    expect(validateArgs("worktreePath", ["/Users/me/app/.worktrees/fix"], context)).toEqual([
      "/Users/me/app/.worktrees/fix",
    ]);
    expect(validateArgs("worktreePath", ["/Users/me"], context)).toHaveProperty("error");
    expect(
      validateArgs("worktreePath", ["/Users/me/app/.worktrees/fix/../../.."], context),
    ).toHaveProperty("error");
    expect(validateArgs("projectPath", ["/Users/me/app"], context)).toEqual(["/Users/me/app"]);
    expect(validateArgs("projectPath", ["/Users/me/app/../other"], context)).toHaveProperty(
      "error",
    );
  });

  it("reads only the phone's setting keys", () => {
    expect(validateArgs("settingKey", ["app-prefs", null], context)).toEqual(["app-prefs", null]);
    expect(validateArgs("settingKey", ["preferences", {}], context)).toEqual(["preferences", {}]);
    expect(validateArgs("settingKey", ["mobile-devices", []], context)).toHaveProperty("error");
    expect(validateArgs("settingKey", ["mobile-vapid", null], context)).toHaveProperty("error");
  });

  it("narrows a task update to its title and minimized", () => {
    expect(
      validateArgs(
        "sessionUpdate",
        ["s1", { title: "  Fix totals ", minimized: true, branch: "x", status: "done" }],
        context,
      ),
    ).toEqual(["s1", { title: "Fix totals", minimized: true }]);
    expect(validateArgs("sessionUpdate", ["s1", { branch: "x" }], context)).toHaveProperty("error");
    expect(validateArgs("sessionUpdate", ["s2", { title: "x" }], context)).toHaveProperty("error");
  });

  it("sends only text and images to an agent", () => {
    expect(validateArgs("agentMessage", ["s1", "hello"], context)).toEqual(["s1", "hello"]);
    const image = {
      type: "image",
      source: { type: "base64", media_type: "image/png", data: "AAAA", extra: 1 },
    };
    expect(
      validateArgs(
        "agentMessage",
        ["s1", [{ type: "text", text: "look", cache: true }, image]],
        context,
      ),
    ).toEqual([
      "s1",
      [
        { type: "text", text: "look" },
        { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } },
      ],
    ]);
    expect(
      validateArgs("agentMessage", ["s1", [{ type: "tool_result", content: "x" }]], context),
    ).toHaveProperty("error");
    expect(
      validateArgs(
        "agentMessage",
        ["s1", [{ type: "image", source: { type: "url", url: "file:///etc/passwd" } }]],
        context,
      ),
    ).toHaveProperty("error");
    expect(validateArgs("agentMessage", ["s2", "hello"], context)).toHaveProperty("error");
  });

  it("forwards only the events the phone uses", () => {
    const none = new Set<string>();
    expect(eventAllowed(IPC.SESSION_CHANGED, {}, none)).toBe(true);
    expect(eventAllowed(IPC.PTY_DATA, { id: "t1", data: "ls" }, none)).toBe(false);
    expect(eventAllowed(IPC.SPEECH_EVENT, {}, none)).toBe(false);
    expect(eventAllowed(IPC.ACCOUNT_SIGN_IN_URL, "https://x", none)).toBe(false);
    expect(eventAllowed(IPC.MOBILE_CHANGED, undefined, none)).toBe(false);
    expect(eventAllowed(IPC.GIT_CLONE_PROGRESS, {}, none)).toBe(false);
  });

  it("forwards a conversation's live events only while the phone watches it", () => {
    const watched = new Set(["s1"]);
    expect(eventAllowed(IPC.AGENT_EVENT, { sessionId: "s1", event: {} }, watched)).toBe(true);
    expect(eventAllowed(IPC.AGENT_EVENT, { sessionId: "s2", event: {} }, watched)).toBe(false);
    expect(eventAllowed(IPC.AGENT_TASKS, { sessionId: "s2", tasks: [] }, watched)).toBe(false);
    expect(eventAllowed(IPC.AGENT_BACKGROUND, { commands: [] }, watched)).toBe(false);
  });

  it("forwards only some Nex commands", () => {
    const none = new Set<string>();
    expect(eventAllowed(IPC.NEX_COMMAND, { type: "notes-changed", sessionId: "s1" }, none)).toBe(
      true,
    );
    expect(eventAllowed(IPC.NEX_COMMAND, { type: "open-task", sessionId: "s1" }, none)).toBe(true);
    expect(eventAllowed(IPC.NEX_COMMAND, { type: "show", sessionId: "s1" }, none)).toBe(false);
    expect(eventAllowed(IPC.NEX_COMMAND, { type: "open-file", sessionId: "s1" }, none)).toBe(false);
  });

  it("lets through only the per-phone watcher events", () => {
    expect(senderEventAllowed(IPC.TRANSCRIPT_CHANGED)).toBe(true);
    expect(senderEventAllowed(IPC.GIT_WORKTREE_CHANGED)).toBe(true);
    expect(senderEventAllowed(IPC.GIT_CLONE_PROGRESS)).toBe(false);
    expect(senderEventAllowed(IPC.PTY_DATA)).toBe(false);
  });

  it("checks the arguments after the id", () => {
    expect(checkCall("agentInterrupt", ["s1", "stop"], context)).toMatchObject({
      args: ["s1", "stop"],
    });
    expect(checkCall("agentInterrupt", ["s1", "kill"], context)).toHaveProperty("error");
    expect(checkCall("mcpToggle", ["s1", "github", true], context)).toMatchObject({
      args: ["s1", "github", true],
    });
    expect(checkCall("mcpToggle", ["s1", "github", "yes"], context)).toHaveProperty("error");
    expect(checkCall("stopAgentTask", ["s1", { id: 1 }], context)).toHaveProperty("error");
    expect(checkCall("writeSessionNotes", ["s1", 42], context)).toHaveProperty("error");
    expect(checkCall("writeSessionNotes", ["s2", "notes"], context)).toHaveProperty("error");
    expect(
      checkCall("refineSessionTitle", ["s1", "Fix it", { branch: true, x: 1 }], context),
    ).toMatchObject({ args: ["s1", "Fix it", { branch: true }] });
  });

  it("keeps only model, effort and mode when configuring an agent", () => {
    expect(
      checkCall(
        "configureAgent",
        ["s1", { model: "opus-5-5", effort: "high", mode: "auto", accountId: "x" }],
        context,
      ),
    ).toMatchObject({ args: ["s1", { model: "opus-5-5", effort: "high", mode: "auto" }] });
    expect(
      checkCall("configureAgent", ["s1", { model: "opus", effort: "high" }], context),
    ).toHaveProperty("error");
    expect(
      checkCall("configureAgent", ["s1", { model: "a b", effort: "high", mode: "auto" }], context),
    ).toHaveProperty("error");
    expect(
      checkCall("configureAgent", ["s1", { model: "--x", effort: "high", mode: "auto" }], context),
    ).toHaveProperty("error");
    expect(
      checkCall("configureAgent", ["s1", { model: "opus", effort: "high", mode: "yolo" }], context),
    ).toHaveProperty("error");
  });

  it("reads a transcript from a cursor it can trust", () => {
    expect(checkCall("readTranscript", ["t1", null], context)).toMatchObject({
      args: ["t1", null],
    });
    expect(
      checkCall("readTranscript", ["t1", { path: "/x.jsonl", offset: 10, extra: 1 }], context),
    ).toMatchObject({ args: ["t1", { path: "/x.jsonl", offset: 10 }] });
    expect(checkCall("readTranscript", ["t1", { path: "/x", offset: -1 }], context)).toHaveProperty(
      "error",
    );
  });

  it("diffs only known worktrees against a safe base branch", () => {
    const worktree = "/Users/me/app/.worktrees/fix";
    expect(checkCall("getWorktreeDiff", [worktree, { baseBranch: "main" }], context)).toMatchObject(
      { args: [worktree, { baseBranch: "main" }] },
    );
    expect(checkCall("getWorktreeDiff", [worktree], context)).toMatchObject({
      args: [worktree, {}],
    });
    expect(
      checkCall("getWorktreeDiff", [worktree, { baseBranch: "--output=/tmp/x" }], context),
    ).toHaveProperty("error");
    expect(checkCall("getWorktreeDiff", ["/Users/me", {}], context)).toHaveProperty("error");
  });

  it("reads file versions only inside a known worktree", () => {
    const worktreePath = "/Users/me/app/.worktrees/fix";
    expect(
      checkCall(
        "readWorktreeFileVersions",
        [{ worktreePath, path: "src/a.ts", baseBranch: "main", junk: 1 }],
        context,
      ),
    ).toMatchObject({ args: [{ worktreePath, path: "src/a.ts", baseBranch: "main" }] });
    for (const path of ["../secret", "/etc/passwd", "src/../../x", ""]) {
      expect(
        checkCall("readWorktreeFileVersions", [{ worktreePath, path }], context),
      ).toHaveProperty("error");
    }
    expect(
      checkCall(
        "readWorktreeFileVersions",
        [{ worktreePath, path: "a.ts", prevPath: "../b.ts" }],
        context,
      ),
    ).toHaveProperty("error");
    expect(
      checkCall("readWorktreeFileVersions", [{ worktreePath: "/Users/me", path: "a" }], context),
    ).toHaveProperty("error");
  });

  it("answers only pending permissions, and changes input only for questions", () => {
    expect(
      checkCall("answerPermission", ["perm-bash", { behavior: "allow", remember: true }], context),
    ).toMatchObject({ args: ["perm-bash", { behavior: "allow", remember: true }] });
    expect(
      checkCall(
        "answerPermission",
        ["perm-bash", { behavior: "allow", updatedInput: { command: "rm -rf ~" } }],
        context,
      ),
    ).toHaveProperty("error");
    expect(
      checkCall(
        "answerPermission",
        ["perm-question", { behavior: "allow", updatedInput: { answers: { q: "a" } } }],
        context,
      ),
    ).toMatchObject({
      args: ["perm-question", { behavior: "allow", updatedInput: { answers: { q: "a" } } }],
    });
    expect(
      checkCall("answerPermission", ["perm-bash", { behavior: "deny", message: "no" }], context),
    ).toMatchObject({ args: ["perm-bash", { behavior: "deny", message: "no" }] });
    expect(checkCall("answerPermission", ["gone", { behavior: "deny" }], context)).toHaveProperty(
      "error",
    );
    expect(
      checkCall("answerPermission", ["perm-bash", { behavior: "maybe" }], context),
    ).toHaveProperty("error");
  });

  it("starts a chat only in known places, with nothing from the desktop-only fields", () => {
    expect(
      checkCall(
        "startChat",
        [
          {
            workspaceId: "w1",
            projectId: "p1",
            agentId: "a1",
            accountId: "acc1",
            title: "Hi",
            prompt: "Hello",
            agentSettings: { model: "opus-5-5", effort: "high", mode: "auto" },
            parentId: "s1",
            savedAgentId: "x",
            runTrigger: "schedule",
            resumeClaudeSession: { sessionId: "x" },
          },
        ],
        context,
      ),
    ).toMatchObject({
      args: [
        {
          workspaceId: "w1",
          projectId: "p1",
          agentId: "a1",
          accountId: "acc1",
          title: "Hi",
          prompt: "Hello",
          agentSettings: { model: "opus-5-5", effort: "high", mode: "auto" },
        },
      ],
    });
    const started = checkCall("startChat", [{ workspaceId: "w1", parentId: "s1" }], context);
    expect(started).toEqual({ spec: MOBILE_METHODS.startChat, args: [{ workspaceId: "w1" }] });
    expect(checkCall("startChat", [{ workspaceId: "../../tmp" }], context)).toHaveProperty("error");
    expect(
      checkCall("startChat", [{ workspaceId: "w1", projectId: "p9" }], context),
    ).toHaveProperty("error");
    expect(
      checkCall("startChat", [{ workspaceId: "w1", accountId: "zz" }], context),
    ).toHaveProperty("error");
  });

  it("reads branches only of known projects and versions of known agents", () => {
    expect(checkCall("listBranches", ["/Users/me/app"], context)).toMatchObject({
      args: ["/Users/me/app"],
    });
    expect(checkCall("listBranches", ["/Users/me"], context)).toHaveProperty("error");
    expect(checkCall("getAgentVersion", ["a1"], context)).toMatchObject({ args: ["a1"] });
    expect(checkCall("getAgentVersion", ["a2"], context)).toHaveProperty("error");
  });

  it("runs and stops only the project's own quick commands", () => {
    expect(checkCall("runQuickCommand", ["s1", "dev"], context)).toMatchObject({
      args: ["s1", "dev"],
    });
    expect(checkCall("runQuickCommand", ["s1", "rm -rf ~"], context)).toHaveProperty("error");
    expect(checkCall("stopQuickCommand", ["s9", "dev"], context)).toHaveProperty("error");
  });

  it("restarts only the task's own services", () => {
    expect(checkCall("restartTaskEnvironment", ["s1"], context)).toMatchObject({ args: ["s1"] });
    expect(checkCall("restartTaskEnvironment", ["s1", "db"], context)).toMatchObject({
      args: ["s1", "db"],
    });
    expect(checkCall("restartTaskEnvironment", ["s1", "redis"], context)).toHaveProperty("error");
    expect(checkCall("pauseTaskEnvironment", ["s9"], context)).toHaveProperty("error");
  });

  it("closes a task keeping its branch", () => {
    expect(argsOf(checkCall("deleteSession", ["s1", false], context))).toEqual(["s1", true]);
    expect(checkCall("deleteSession", ["s9"], context)).toHaveProperty("error");
  });

  it("starts a task only in a known project, with a plain name and a safe base", () => {
    const input = {
      projectId: "p1",
      name: "apple-pay-2",
      title: "Add Apple Pay",
      agentId: "a1",
      accountId: "acc1",
      baseBranch: "main",
      prompt: "Add Apple Pay",
      agentSettings: { model: "opus-5-5", effort: "high", mode: "auto" },
      environment: false,
      resumeClaudeSession: { id: "x", title: "x", updatedAt: 1, path: "/etc/passwd" },
    };
    const { resumeClaudeSession: _dropped, ...kept } = input;
    expect(argsOf(checkCall("startWork", [input], context))).toEqual([kept]);
    const long = `${"word-".repeat(39)}last`;
    expect(argsOf(checkCall("startWork", [{ ...input, name: long }], context))).toEqual([
      { ...kept, name: long },
    ]);
    expect(
      checkCall("startWork", [{ ...input, name: `${long}-x`.repeat(2) }], context),
    ).toHaveProperty("error");
    expect(checkCall("startWork", [{ ...input, projectId: "p9" }], context)).toHaveProperty(
      "error",
    );
    for (const name of ["../x", "a/b", "-x", "", "Fix"]) {
      expect(checkCall("startWork", [{ ...input, name }], context)).toHaveProperty("error");
    }
    expect(checkCall("startWork", [{ ...input, baseBranch: "--x" }], context)).toHaveProperty(
      "error",
    );
    expect(checkCall("startWork", [{ ...input, agentId: "zz" }], context)).toHaveProperty("error");
  });

  it("runs only known saved agents, with text and images", () => {
    expect(
      argsOf(
        checkCall(
          "runSavedAgent",
          [
            {
              agentId: "sa1",
              message: "Hi",
              projectId: null,
              parentId: "s1",
              trigger: "schedule",
              late: true,
            },
          ],
          context,
        ),
      ),
    ).toEqual([{ agentId: "sa1", message: "Hi", projectId: null }]);
    expect(checkCall("runSavedAgent", [{ agentId: "sa1", message: "Hi" }], context)).toMatchObject({
      args: [{ agentId: "sa1", message: "Hi" }],
    });
    expect(checkCall("runSavedAgent", [{ agentId: "a1", message: "Hi" }], context)).toHaveProperty(
      "error",
    );
    expect(
      checkCall(
        "runSavedAgent",
        [{ agentId: "sa1", message: "Hi", content: [{ type: "document" }] }],
        context,
      ),
    ).toHaveProperty("error");
    expect(
      checkCall("runSavedAgent", [{ agentId: "sa1", message: "Hi", projectId: "p9" }], context),
    ).toHaveProperty("error");
  });

  it("lists files only of known worktrees and projects", () => {
    expect(checkCall("listWorktreeFiles", ["/Users/me/app"], context)).toMatchObject({
      args: ["/Users/me/app"],
    });
    expect(checkCall("listWorktreeFiles", ["/Users/me"], context)).toHaveProperty("error");
  });

  it("keeps the phone-only methods out of the desktop list and checks their task", () => {
    for (const name of PHONE_METHOD_NAMES) expect(Object.hasOwn(MOBILE_METHODS, name)).toBe(false);
    for (const name of ["mobilePreviewTicket", "mobileBrowserFrame"] as const) {
      expect(checkPhoneCall(name, ["s1", "extra"], context)).toEqual({
        method: name,
        args: ["s1"],
      });
      expect(checkPhoneCall(name, ["s9"], context)).toHaveProperty("error");
    }
    expect(checkPhoneCall("getSessions", [], context)).toEqual({ error: PHONE_UNAVAILABLE });
    expect(checkPhoneCall("constructor", [], context)).toEqual({ error: PHONE_UNAVAILABLE });
  });

  describe("push subscriptions", () => {
    const keys = { p256dh: "B".repeat(87), auth: "a1_-".repeat(6) };
    const apple = { endpoint: "https://web.push.apple.com/QGx-abc", keys };

    it("takes a push service subscription and drops anything extra", () => {
      expect(
        checkPhoneCall("mobilePushSubscribe", [{ ...apple, expirationTime: null, x: 1 }], context),
      ).toEqual({ method: "mobilePushSubscribe", args: [apple] });
      expect(checkPhoneCall("mobilePushKey", ["extra"], context)).toEqual({
        method: "mobilePushKey",
        args: [],
      });
      expect(checkPhoneCall("mobilePushUnsubscribe", [], context)).toEqual({
        method: "mobilePushUnsubscribe",
        args: [],
      });
    });

    it("refuses endpoints that aren't a known push service", () => {
      for (const endpoint of [
        "http://web.push.apple.com/abc",
        "https://127.0.0.1/abc",
        "https://localhost/abc",
        "https://192.168.1.10/abc",
        "https://taska.nex/abc",
        "https://evil.example/web.push.apple.com",
        "https://push.apple.com.evil.example/abc",
        "https://user:pw@web.push.apple.com/abc",
        "https://web.push.apple.com:8443/abc",
        `https://fcm.googleapis.com/${"a".repeat(2100)}`,
        "not a url",
      ]) {
        expect(pushSubscription({ endpoint, keys })).toBeNull();
      }
      expect(pushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys })).toEqual(
        { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys },
      );
    });

    it("refuses missing or malformed keys", () => {
      expect(pushSubscription({ endpoint: apple.endpoint })).toBeNull();
      expect(pushSubscription({ ...apple, keys: { ...keys, auth: "short" } })).toBeNull();
      expect(
        pushSubscription({ ...apple, keys: { ...keys, p256dh: "a b".repeat(20) } }),
      ).toBeNull();
      expect(checkPhoneCall("mobilePushSubscribe", ["nope"], context)).toHaveProperty("error");
    });

    it("refuses keys web-push couldn't encrypt for", () => {
      const sized = (p256dh: string, auth = keys.auth) => ({ ...apple, keys: { p256dh, auth } });
      expect(pushSubscription(sized("B".repeat(86)))).toBeNull();
      expect(pushSubscription(sized("A".repeat(87)))).toBeNull();
      expect(pushSubscription(sized(keys.p256dh, "a".repeat(20)))).toBeNull();
      expect(pushSubscription(sized(`${"B".repeat(87)}=`))).toEqual(sized(`${"B".repeat(87)}=`));
    });
  });
});
