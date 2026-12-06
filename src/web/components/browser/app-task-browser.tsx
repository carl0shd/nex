import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeAddress } from "@/components/browser/address";
import { BrowserPanel } from "@/components/browser/browser-panel";
import { BrowserError, BrowserStart } from "@/components/browser/browser-states";
import type { ViewportDevice } from "@/components/browser/browser-viewport";
import {
  BrowserWebview,
  type BrowserPage,
  type WebviewHandle,
} from "@/components/browser/browser-webview";
import { envAddresses, mainAddress } from "@/lib/task-environment";
import { notifyCompact } from "@/lib/notify";
import { useEnvironmentsStore } from "@/stores/environments.store";

const remembered = new Map<string, { url: string; device: ViewportDevice }>();

function startingUrl(sessionId: string): string {
  const saved = remembered.get(sessionId)?.url;
  if (saved) return saved;
  const env = useEnvironmentsStore.getState().tasks[sessionId];
  return (env && mainAddress(env)?.url) ?? "";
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
      }}
      overlay={
        page.error && (
          <BrowserError
            url={page.error.url}
            description={page.error.description}
            onRetry={() => page.error && open(page.error.url)}
          />
        )
      }
    >
      {startUrl ? (
        <BrowserWebview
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
