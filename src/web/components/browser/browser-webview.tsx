import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { BROWSER_PARTITION } from "@native/browser/partition";

const ABORTED = -3;

type WebviewElement = HTMLElement & {
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  loadURL: (url: string) => Promise<void>;
  getURL: () => string;
  getTitle: () => string;
  isLoading: () => boolean;
  getWebContentsId: () => number;
  openDevTools: () => void;
  reloadIgnoringCache: () => void;
};

type FailEvent = Event & {
  errorCode: number;
  errorDescription: string;
  validatedURL: string;
  isMainFrame: boolean;
};

export interface BrowserPage {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  error: { description: string; url: string } | null;
}

export interface WebviewHandle {
  devTools: () => void;
  hardReload: () => void;
  back: () => void;
  forward: () => void;
  reload: () => void;
  stop: () => void;
  load: (url: string) => void;
}

function readPage(view: WebviewElement, error: BrowserPage["error"]): BrowserPage {
  return {
    url: view.getURL(),
    title: view.getTitle(),
    canGoBack: view.canGoBack(),
    canGoForward: view.canGoForward(),
    loading: view.isLoading(),
    error,
  };
}

export function BrowserWebview({
  sessionId,
  src,
  onPageChange,
  ref,
}: {
  sessionId: string;
  src: string;
  onPageChange: (page: BrowserPage) => void;
  ref?: Ref<WebviewHandle>;
}) {
  const viewRef = useRef<WebviewElement>(null);
  const readyRef = useRef(false);
  const [initialSrc] = useState(src);
  const onPageChangeRef = useRef(onPageChange);
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  });

  useImperativeHandle(ref, () => {
    const act = (action: (view: WebviewElement) => void) => () => {
      const view = viewRef.current;
      if (view && readyRef.current) action(view);
    };
    return {
      devTools: act((view) => view.openDevTools()),
      hardReload: act((view) => view.reloadIgnoringCache()),
      back: act((view) => view.goBack()),
      forward: act((view) => view.goForward()),
      reload: act((view) => view.reload()),
      stop: act((view) => view.stop()),
      load: (url) => {
        const view = viewRef.current;
        if (!view) return;
        if (readyRef.current) void view.loadURL(url).catch(() => {});
        else view.setAttribute("src", url);
      },
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    let error: BrowserPage["error"] = null;
    let contentsId: number | null = null;
    const publish = () => {
      if (readyRef.current) onPageChangeRef.current(readPage(view, error));
    };
    const ready = () => {
      readyRef.current = true;
      contentsId = view.getWebContentsId();
      window.api.browserAttach(sessionId, contentsId);
      publish();
    };
    const started = () => {
      error = null;
      publish();
    };
    const failed = (event: Event) => {
      const fail = event as FailEvent;
      if (!fail.isMainFrame || fail.errorCode === ABORTED) return;
      error = { description: fail.errorDescription, url: fail.validatedURL };
      if (readyRef.current) publish();
      else {
        onPageChangeRef.current({
          url: fail.validatedURL,
          title: "",
          canGoBack: false,
          canGoForward: false,
          loading: false,
          error,
        });
      }
    };
    const events = [
      "did-navigate",
      "did-navigate-in-page",
      "page-title-updated",
      "did-stop-loading",
    ] as const;
    const attach = () => {
      contentsId = view.getWebContentsId();
      window.api.browserAttach(sessionId, contentsId);
    };
    view.addEventListener("did-attach", attach);
    view.addEventListener("dom-ready", ready);
    view.addEventListener("did-start-loading", started);
    view.addEventListener("did-fail-load", failed);
    for (const name of events) view.addEventListener(name, publish);
    return () => {
      if (contentsId !== null) window.api.browserDetach(sessionId, contentsId);
      view.removeEventListener("did-attach", attach);
      view.removeEventListener("dom-ready", ready);
      view.removeEventListener("did-start-loading", started);
      view.removeEventListener("did-fail-load", failed);
      for (const name of events) view.removeEventListener(name, publish);
    };
  }, [sessionId]);

  return (
    <webview
      ref={viewRef as Ref<HTMLWebViewElement>}
      src={initialSrc}
      partition={BROWSER_PARTITION}
      className="flex size-full bg-canvas"
    />
  );
}
