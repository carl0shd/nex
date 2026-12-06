import { useEffect, useState } from "react";
import type { SessionFile, SessionFilePreview } from "@native/chats/types";
import { ipcErrorMessage } from "@/lib/ipc-error";

const sameFiles = (a: readonly SessionFile[], b: readonly SessionFile[]) =>
  a.length === b.length &&
  a.every(
    (file, index) =>
      file.path === b[index]?.path &&
      file.modifiedAt === b[index]?.modifiedAt &&
      file.size === b[index]?.size &&
      file.writing === b[index]?.writing,
  );

export function useSessionFiles(sessionId: string, enabled = true): SessionFile[] | null {
  const [files, setFiles] = useState<SessionFile[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () =>
      void Promise.resolve(window.api.listSessionFiles(sessionId))
        .then((next) => {
          if (cancelled) return;
          const list = next ?? [];
          setFiles((previous) => (previous && sameFiles(previous, list) ? previous : list));
        })
        .catch(() => !cancelled && setFiles((previous) => previous ?? []));
    load();
    const unwatch = window.api.watchSessionFiles(sessionId, load);
    return () => {
      cancelled = true;
      if (typeof unwatch === "function") unwatch();
    };
  }, [sessionId, enabled]);

  return enabled ? files : null;
}

export type FilePreviewState =
  | { status: "loading" }
  | { status: "ready"; preview: SessionFilePreview }
  | { status: "failed"; message: string };

const LOADING: FilePreviewState = { status: "loading" };

export function useSessionFilePreview(
  sessionId: string,
  path: string | null,
  version: number,
): FilePreviewState {
  const [state, setState] = useState<{
    key: string;
    file: string;
    value: FilePreviewState;
  } | null>(null);
  const file = `${sessionId}:${path}`;
  const key = `${file}:${version}`;

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void Promise.resolve(window.api.readSessionFile(sessionId, path))
      .then((preview) => {
        if (cancelled) return;
        setState({
          key,
          file,
          value: { status: "ready", preview: preview ?? { kind: "binary" } },
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({ key, file, value: { status: "failed", message: ipcErrorMessage(error) } });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, path, key, file]);

  return state?.file === file ? state.value : LOADING;
}
