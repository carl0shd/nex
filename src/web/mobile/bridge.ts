import { PHONE_UNAVAILABLE, type PhoneMethod } from "@native/mobile/bridge-methods";
import { setFileUrlBase } from "@/lib/workspace-image";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useMemoryStore } from "@/stores/memory.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { MobileConnection } from "./connection";
import { createSocketApi } from "./socket-api";

let connection: MobileConnection | null = null;

function resync() {
  void useWorkspaceStore.getState().load();
  void usePermissionStore.getState().start();
  void useSavedAgentsStore.getState().load();
  void useMemoryStore.getState().refresh();
  if (useEnvironmentsStore.getState().status?.enabled) {
    void useEnvironmentsStore.getState().reloadTasks();
  }
}

export function installSocketApi(onRevoked: () => void): MobileConnection {
  if (connection) {
    connection.restart();
    return connection;
  }
  connection = new MobileConnection(resync, onRevoked);
  window.api = createSocketApi(connection);
  setFileUrlBase("/nex-file/");
  connection.start();
  return connection;
}

export function watchSessions(sessionIds: string[]): void {
  connection?.watchSessions(sessionIds);
}

function callPhone(method: PhoneMethod, ...args: unknown[]): Promise<unknown> {
  return connection ? connection.call(method, args) : Promise.reject(new Error(PHONE_UNAVAILABLE));
}

export const previewTicket = (sessionId: string) =>
  callPhone("mobilePreviewTicket", sessionId).then((value) => (value as { ticket: string }).ticket);

export const browserFrame = (sessionId: string) =>
  callPhone("mobileBrowserFrame", sessionId).then((value) =>
    typeof value === "string" ? value : null,
  );

export const pushKey = () =>
  callPhone("mobilePushKey").then((value) => {
    if (typeof value !== "string") throw new Error(PHONE_UNAVAILABLE);
    return value;
  });

export const pushSubscribe = (subscription: PushSubscriptionJSON) =>
  callPhone("mobilePushSubscribe", subscription).then(() => undefined);

export const pushUnsubscribe = () => callPhone("mobilePushUnsubscribe").then(() => undefined);
