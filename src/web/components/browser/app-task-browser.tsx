import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeAddress } from "@/components/browser/address";
import { BrowserPanel } from "@/components/browser/browser-panel";
import { Expand } from "@/components/atoms/expand";
import { ClaudeBrowsingBanner } from "@/components/browser/browser-chrome";
import { ClaudeCursor } from "@/components/browser/browser-viewport";
import { BrowserError, BrowserStart } from "@/components/browser/browser-states";
import type { ViewportDevice } from "@/components/browser/browser-viewport";
import {
  BrowserWebview,
  type BrowserPage,
  type WebviewHandle,
} from "@/components/browser/browser-webview";
import { envAddresses, mainAddress } from "@/lib/task-environment";
import { notify, notifyCompact } from "@/lib/notify";
import { useAgentBrowserStore } from "@/stores/agent-browser.store";
import { useEnvironmentsStore } from "@/stores/environments.store";

const DRIVING_MS = 8_000;

function useRecent(at: number | null, ms: number): boolean {
  const [expired, setExpired] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setExpired(at), Math.max(0, at + ms - Date.now()));
    return () => clearTimeout(timer);
  }, [at, ms]);
  return at !== null && expired !== at;
}

const remembered = new Map<string, { url: string; device: ViewportDevice }>();

function startingUrl(sessionId: string): string {
  const saved = remembered.get(sessionId)?.url;
  if (saved) return saved;
  const env = useEnvironmentsStore.getState().tasks[sessionId];
  return (
    (env && mainAddress(env)?.url) ?? useAgentBrowserStore.getState().activity[sessionId]?.url ?? ""
  );
}

export interface BrowserOpenRequest {
  url: string;
  request: number;
}

export function AppTaskBrowser({
  sessionId,
  openRequest,
}: {
  sessionId: string;
  openRequest: BrowserOpenRequest | null;
}) {
  const env = useEnvironmentsStore((s) => s.tasks[sessionId]);
  const shortcuts = useMemo(() => (env ? envAddresses(env) : []), [env]);
  const [startUrl, setStartUrl] = useState(() => openRequest?.url ?? startingUrl(sessionId));
  const [device, setDevice] = useState<ViewportDevice>(
    () => remembered.get(sessionId)?.device ?? "desktop",
  );
  const [page, setPage] = useState<BrowserPage>(() => ({
    url: startUrl,
    title: "",
    canGoBack: false,
    canGoForward: false,
    loading: Boolean(startUrl),
    error: null,
  }));
  const webview = useRef<WebviewHandle>(null);
  const activity = useAgentBrowserStore((s) => s.activity[sessionId]);
  const driving = useRecent(activity?.at ?? null, DRIVING_MS) && Boolean(activity);

  const remember = (url: string, nextDevice: ViewportDevice) =>
    remembered.set(sessionId, { url, device: nextDevice });

  const open = (url: string) => {
    setPage((current) => ({ ...current, url, loading: true, error: null }));
    remember(url, device);
    if (startUrl) webview.current?.load(url);
    else setStartUrl(url);
  };

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  const handledRequest = useRef(openRequest?.request ?? 0);
  useEffect(() => {
    if (!openRequest || openRequest.request === handledRequest.current) return;
    handledRequest.current = openRequest.request;
    openRef.current(openRequest.url);
  }, [openRequest]);

  const navigate = (input: string) => {
    const url = normalizeAddress(input);
    if (url) open(url);
    else notifyCompact({ tone: "red", title: "Nex only opens web addresses here" });
  };

  return (
    <BrowserPanel
      url={page.url}
      loading={page.loading}
      canGoBack={page.canGoBack}
      canGoForward={page.canGoForward}
      device={device}
      onDeviceChange={(next) => {
        setDevice(next);
        remember(page.url, next);
      }}
      controls={{
        onNavigate: navigate,
        onBack: () => webview.current?.back(),
        onForward: () => webview.current?.forward(),
        onReload: () => (page.error ? open(page.error.url) : webview.current?.reload()),
        onStop: () => webview.current?.stop(),
        onOpenExternal: () => void window.api.openExternalUrl(page.url),
        onCopyUrl: () => {
          void navigator.clipboard.writeText(page.url);
          notifyCompact({ tone: "green", title: "Address copied" });
        },
        onScreenshot: () =>
          void window.api.browserScreenshot(sessionId).then((path) =>
            path
              ? notifyCompact({
                  tone: "green",
                  title: "Screenshot saved to Downloads",
                  action: "Open",
                  onAction: () => void window.api.openInFinder(path),
                })
              : notifyCompact({ tone: "red", title: "Nex couldn't take the screenshot" }),
          ),
        onHardReload: () => webview.current?.hardReload(),
        onDevTools: () => webview.current?.devTools(),
        onClearData: () =>
          notify(
            {
              tone: "orange",
              status: "Browser",
              title: "Clear browsing data?",
              body: "Signs you out of every site in Nex's browser and deletes its cookies and cache, for every task.",
              actions: [
                {
                  label: "Clear",
                  kind: "danger",
                  onClick: () =>
                    void window.api.clearBrowsingData().then(() => {
                      webview.current?.reload();
                      notifyCompact({ tone: "green", title: "Browsing data cleared" });
                    }),
                },
              ],
            },
            { id: "clear-browsing-data" },
          ),
      }}
      driving={driving}
      banner={
        activity && (
          <Expand open={driving}>
            <ClaudeBrowsingBanner
              status={activity.status}
              onTakeOver={() => useAgentBrowserStore.getState().dismiss(sessionId)}
            />
          </Expand>
        )
      }
      overlay={
        <>
          {page.error && (
            <BrowserError
              url={page.error.url}
              description={page.error.description}
              onRetry={() => page.error && open(page.error.url)}
            />
          )}
          {activity?.point && device === "desktop" && (
            <ClaudeCursor
              visible={driving}
              x={activity.point.x}
              y={activity.point.y}
              action={activity.status}
              clickAt={activity.pointAt ?? 0}
            />
          )}
        </>
      }
    >
      {startUrl ? (
        <BrowserWebview
          sessionId={sessionId}
          ref={webview}
          src={startUrl}
          onPageChange={(next) => {
            setPage(next);
            if (next.url) remember(next.url, device);
          }}
        />
      ) : (
        <BrowserStart shortcuts={shortcuts} onOpen={open} />
      )}
    </BrowserPanel>
  );
}
