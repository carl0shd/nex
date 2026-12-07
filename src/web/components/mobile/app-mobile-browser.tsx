import { useEffect, useState } from "react";
import { previewOpenUrl } from "@native/mobile/preview-paths";
import { Button } from "@/components/atoms/button";
import {
  BrowserFrame,
  BrowserNote,
  DrivenFrame,
  MobileBrowser,
  PhoneAddressBar,
  ServiceSheet,
} from "@/components/mobile/mobile-browser";
import { useRecent } from "@/hooks/use-recent";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { envControls } from "@/lib/mobile-actions";
import { phoneServices } from "@/lib/mobile-browser";
import { sessionPlace } from "@/lib/session-place";
import { usePreviewOrigin } from "@/mobile/boot";
import { browserFrame, previewTicket } from "@/mobile/bridge";
import { BROWSER_DRIVING_MS, useAgentBrowserStore } from "@/stores/agent-browser.store";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const FRAME_POLL_MS = 1_500;

function useDrivenFrame(sessionId: string, driving: boolean): string | null {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    if (!driving) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const next = await browserFrame(sessionId).catch(() => null);
      if (cancelled) return;
      if (next) setImage(next);
      timer = setTimeout(() => void read(), FRAME_POLL_MS);
    };
    void read();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sessionId, driving]);
  return driving ? image : null;
}

function usePreviewSrc(
  sessionId: string,
  origin: string | null,
  service: string | null,
  active: boolean,
  reloads: number,
) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!origin || !active) return;
    let cancelled = false;
    void previewTicket(sessionId)
      .then((ticket) => {
        if (cancelled) return;
        setError(null);
        setSrc(previewOpenUrl(origin, ticket, sessionId, service));
      })
      .catch((reason: unknown) => !cancelled && setError(ipcErrorMessage(reason)));
    return () => {
      cancelled = true;
      // A ticket opens once, so the next render must never mount the old address again.
      setSrc(null);
    };
  }, [sessionId, origin, service, active, reloads]);
  return { src: active ? src : null, error };
}

export function AppMobileBrowser({ sessionId }: { sessionId: string }) {
  const origin = usePreviewOrigin();
  const env = useEnvironmentsStore((s) => s.tasks[sessionId]);
  const environmentsOn = useEnvironmentsStore((s) => s.status?.enabled ?? false);
  const startEnvironment = useEnvironmentsStore((s) => s.startTask);
  const envOff = useWorkspaceStore(
    (s) => s.sessions.find((item) => item.id === sessionId)?.envOff ?? false,
  );
  const hasEnvironment = useWorkspaceStore((s) => {
    const session = s.sessions.find((item) => item.id === sessionId);
    const project = session && sessionPlace(session, s)?.project;
    return (project?.environment?.services.length ?? 0) > 0;
  });
  const turnEnvironmentOn = useWorkspaceStore((s) => s.turnEnvironmentOn);
  const activity = useAgentBrowserStore((s) => s.activity[sessionId]);
  const dismiss = useAgentBrowserStore((s) => s.dismiss);
  const driving = useRecent(activity?.at ?? null, BROWSER_DRIVING_MS) && Boolean(activity);
  const frame = useDrivenFrame(sessionId, driving);
  const [service, setService] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [reloads, setReloads] = useState(0);

  const services = phoneServices(env);
  const current = services.find((item) => item.key === service) ?? services[0];
  const preview = usePreviewSrc(
    sessionId,
    origin,
    current?.key ?? null,
    Boolean(current) && !driving,
    reloads,
  );
  const configured = environmentsOn && hasEnvironment;
  const controls = envControls(env, { off: configured && envOff, configured });
  const tone = controls?.tone ?? "idle";

  const start = () => {
    if (envOff) turnEnvironmentOn(sessionId);
    startEnvironment(sessionId);
  };

  const address = driving
    ? (activity?.url?.replace(/^https?:\/\//, "") ?? current?.address ?? "")
    : (current?.address ?? "");

  const body = (() => {
    if (driving) return <DrivenFrame image={frame} />;
    if (!current) {
      const startable = controls && (controls.start || controls.resume);
      return (
        <BrowserNote
          action={
            startable && (
              <Button variant="secondary" size="touch" onClick={start}>
                {controls.start ? "Start environment" : "Resume environment"}
              </Button>
            )
          }
        >
          {env && env.status === "running"
            ? "This task has nothing to open in a browser."
            : "This task’s environment isn’t running."}
        </BrowserNote>
      );
    }
    if (!origin) return <BrowserNote>Your Mac isn’t sharing task pages right now.</BrowserNote>;
    if (preview.error) return <BrowserNote>{preview.error}</BrowserNote>;
    return preview.src ? <BrowserFrame src={preview.src} title={current.name} /> : null;
  })();

  return (
    <>
      <MobileBrowser
        bar={
          (current || driving) && (
            <PhoneAddressBar
              address={address}
              tone={driving ? "green" : tone}
              onReload={driving ? undefined : () => setReloads((count) => count + 1)}
              onPick={!driving && services.length > 1 ? () => setPicking(true) : undefined}
            />
          )
        }
        driving={driving && activity ? activity.status : null}
        onTakeOver={() => dismiss(sessionId)}
      >
        {body}
      </MobileBrowser>
      <ServiceSheet
        open={picking}
        onOpenChange={setPicking}
        services={services}
        selected={current?.key ?? null}
        onSelect={setService}
      />
    </>
  );
}
