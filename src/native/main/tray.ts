import { join } from "path";
import { Menu, Tray, app, nativeImage, type MenuItemConstructorOptions } from "electron";
import { WAITING_SHOWN, trayLabel, trayTooltip, type TrayState } from "@native/main/tray-state";

export interface TrayActions {
  open: () => void;
  openTask: (sessionId: string) => void;
  read: () => TrayState;
}

let tray: Tray | null = null;
let shownKey = "";

function trayImage(name: "trayTemplate" | "trayAttentionTemplate") {
  const root = app.getAppPath().replace(/app\.asar$/, "app.asar.unpacked");
  const image = nativeImage.createFromPath(join(root, "build", "tray", `${name}.png`));
  image.setTemplateImage(true);
  return image;
}

function menu(state: TrayState, actions: TrayActions) {
  const template: MenuItemConstructorOptions[] = [
    { label: "Open Nex", click: actions.open },
    { type: "separator" },
  ];
  if (state.waiting.length > 0) {
    template.push(
      { label: "Needs you", enabled: false },
      ...state.waiting.slice(0, WAITING_SHOWN).map((item) => ({
        label: trayLabel(item.title),
        click: () => actions.openTask(item.id),
      })),
      { type: "separator" },
    );
  }
  if (state.working > 0) {
    template.push(
      { label: state.working === 1 ? "1 working" : `${state.working} working`, enabled: false },
      { type: "separator" },
    );
  }
  template.push({ label: "Quit Nex", click: () => app.quit() });
  return Menu.buildFromTemplate(template);
}

export function showTray(actions: TrayActions): void {
  if (tray) return;
  tray = new Tray(trayImage("trayTemplate"));
  shownKey = "";
  const popUp = () => tray?.popUpContextMenu(menu(actions.read(), actions));
  tray.on("click", popUp);
  tray.on("right-click", popUp);
  updateTray(actions.read());
}

export function updateTray(state: TrayState): void {
  if (!tray) return;
  const waiting = state.waiting.length;
  const key = `${waiting}:${state.working}`;
  if (key === shownKey) return;
  shownKey = key;
  tray.setImage(trayImage(waiting > 0 ? "trayAttentionTemplate" : "trayTemplate"));
  tray.setTitle(waiting > 0 ? String(waiting) : "", { fontType: "monospacedDigit" });
  tray.setToolTip(trayTooltip(state));
}

export function hideTray(): void {
  tray?.destroy();
  tray = null;
}

export const trayShown = () => tray !== null;
