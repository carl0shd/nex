import { useState, type ComponentType, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { LogoTile } from "@/components/atoms/logo-tile";
import { NexLogo } from "@/components/atoms/nex-logo";
import { Shimmer } from "@/components/atoms/shimmer";
import { Spinner } from "@/components/atoms/spinner";
import { StatusDot } from "@/components/atoms/status-dot";
import { Button } from "@/components/atoms/button";
import { Switch } from "@/components/atoms/switch";
import type { Connector, ConnectorGroup } from "@/components/composer/add-menu";
import { connectorTone } from "@/lib/connectors";
import { cn } from "@/lib/utils";

export type BlockIcon = ComponentType<{ width?: number; height?: number; strokeWidth?: number }>;
type Tone = "muted" | "green" | "red" | "orange" | "accent";

export function NexBlockIcon({ height = 13 }: { width?: number; height?: number }) {
  return <NexLogo height={height} />;
}

const ICON_TONE: Record<Tone, string> = {
  muted: "text-ink-4",
  green: "text-green",
  red: "text-red",
  orange: "text-orange",
  accent: "text-accent-ink",
};

const META_TONE: Record<Tone, string> = {
  muted: "text-ink-4",
  green: "text-green",
  red: "text-red",
  orange: "text-orange",
  accent: "text-accent-ink",
};

export function DiffCount({ added, removed }: { added?: number; removed?: number }) {
  return (
    <span className="shrink-0 font-mono text-2xs">
      {added !== undefined && <span className="text-green">+{added}</span>}{" "}
      {removed ? <span className="text-red">−{removed}</span> : null}
    </span>
  );
}

export function BlockTag({
  children,
  tone = "neutral",
  mono = false,
}: {
  children: ReactNode;
  tone?: "neutral" | "new";
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex h-[18px] shrink-0 items-center gap-[5px] rounded-[5px] px-1.5",
        tone === "new" ? "bg-green-tint text-accent-ink" : "bg-hover text-ink-3",
        mono ? "font-mono text-3xs" : "text-2xs",
      )}
    >
      {children}
    </span>
  );
}

export function BlockRow({
  icon: Icon,
  lead,
  tone = "muted",
  verb,
  running = false,
  target,
  prose = false,
  code = false,
  aside,
  tags,
  diff,
  meta,
  metaTone = "muted",
  chevron,
  actions,
  onToggle,
}: {
  icon?: BlockIcon;
  lead?: ReactNode;
  tone?: Tone;
  verb: string;
  running?: boolean;
  target?: ReactNode;
  prose?: boolean;
  code?: boolean;
  aside?: ReactNode;
  tags?: ReactNode;
  diff?: { added?: number; removed?: number };
  meta?: ReactNode;
  metaTone?: Tone;
  chevron?: "right" | "down";
  actions?: ReactNode;
  onToggle?: () => void;
}) {
  return (
    <div
      className={cn("flex h-[30px] min-w-0 items-center gap-[9px]", onToggle && "cursor-pointer")}
      onClick={onToggle}
    >
      <span className={cn("flex w-3.5 shrink-0 justify-center", !running && ICON_TONE[tone])}>
        {running ? (
          <Spinner />
        ) : (
          (lead ?? (Icon && <Icon width={13} height={13} strokeWidth={2} />))
        )}
      </span>
      {running ? (
        <Shimmer className="shrink-0 text-sm font-medium">{verb}</Shimmer>
      ) : (
        <span className="shrink-0 text-sm font-medium text-ink-2">{verb}</span>
      )}
      {target && (
        <span
          className={cn("truncate", code && !prose ? "font-mono text-xs" : "text-sm", "text-ink-3")}
        >
          {target}
        </span>
      )}
      {aside && <span className="truncate text-xs text-ink-4">{aside}</span>}
      {tags}
      {diff && <DiffCount {...diff} />}
      <span
        className={cn(
          "ml-auto shrink-0 text-2xs whitespace-nowrap tabular-nums",
          META_TONE[metaTone],
        )}
      >
        {meta}
      </span>
      {chevron && (
        <span className="flex shrink-0 text-ink-4">
          <ChevronRight
            width={12}
            height={12}
            strokeWidth={2}
            className={cn(
              "transition-[rotate] duration-200 ease-out-strong",
              chevron === "down" && "rotate-90",
            )}
          />
        </span>
      )}
      {actions && <span className="flex shrink-0">{actions}</span>}
    </div>
  );
}

export function WorkSummaryRow({
  verb,
  steps,
  failed,
  open,
  onToggle,
}: {
  verb: string;
  steps?: string;
  failed?: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="group interactive press-wide flex h-[30px] max-w-full min-w-0 cursor-pointer items-center gap-[9px] self-start text-left select-none"
    >
      <span className="flex w-3.5 shrink-0 justify-center text-ink-4 transition-colors duration-150 group-hover:text-ink-2">
        <ChevronRight
          width={13}
          height={13}
          strokeWidth={2}
          className={cn("transition-[rotate] duration-200 ease-out-strong", open && "rotate-90")}
        />
      </span>
      <span className="shrink-0 text-sm font-medium text-ink-2">{verb}</span>
      {(steps || failed) && (
        <span className="truncate text-sm text-ink-3">
          {steps && `· ${steps}`}
          {failed && (
            <>
              {steps ? " · " : "· "}
              <span className="text-red">{failed}</span>
            </>
          )}
        </span>
      )}
    </button>
  );
}

export function BlockNote({
  children,
  mono = false,
  wrap = false,
}: {
  children: ReactNode;
  mono?: boolean;
  wrap?: boolean;
}) {
  return (
    <span
      className={cn(
        "-mt-1 ml-[23px] block",
        mono ? "font-mono text-2xs text-ink-5" : "text-xs text-ink-4",
        mono && (wrap ? "break-all whitespace-pre-wrap" : "truncate"),
      )}
    >
      {children}
    </span>
  );
}

export function BlockDetail({
  children,
  padding = "md",
  prose = false,
  className,
}: {
  children: ReactNode;
  padding?: "row" | "md" | "lines" | "image";
  prose?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-1 ml-[23px] rounded-control bg-inset text-ink-3 shadow-[inset_0_0_0_1px_var(--line-soft)]",
        prose ? "text-xs leading-[18px]" : "font-mono text-2xs leading-[18px]",
        padding === "row" && "px-3 py-1",
        padding === "md" && "px-3 py-2",
        padding === "lines" && "py-1.5 leading-[19px]",
        padding === "image" && "p-2.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export type NumberedDiffLine = { n?: number; sign: "+" | "-" | " "; code: string };

export function DiffLines({
  lines,
  numbered = true,
}: {
  lines: NumberedDiffLine[];
  numbered?: boolean;
}) {
  return (
    <BlockDetail padding="lines">
      {lines.map((line, i) => (
        <div
          key={i}
          className={cn(
            "flex pr-2.5 text-ink",
            line.sign === "+" && "bg-green-tint/80",
            line.sign === "-" && "bg-red-tint/80",
          )}
        >
          {numbered && (
            <span className="w-[30px] shrink-0 pr-2 text-right text-ink-6">{line.n}</span>
          )}
          <span
            className={cn(
              "shrink-0",
              numbered ? "w-3.5" : "w-[18px] text-center",
              line.sign === "+" ? "text-green" : line.sign === "-" ? "text-red" : "text-ink-6",
            )}
          >
            {line.sign === " " ? "" : line.sign}
          </span>
          <span className="whitespace-pre">{line.code}</span>
        </div>
      ))}
    </BlockDetail>
  );
}

export type OutputLine = { text: string; tone?: "muted" | "ink" | "red" | "orange" };

const LINE_TONE = { muted: "", ink: "text-ink-2", red: "text-red", orange: "text-orange" };

export function OutputLines({
  lines,
  visible,
  onOpenInTerminal,
}: {
  lines: OutputLine[];
  visible?: number;
  onOpenInTerminal?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = visible === undefined ? 0 : Math.max(0, lines.length - visible);
  const shown = expanded || !hidden ? lines : lines.slice(-visible!);
  return (
    <BlockDetail className="flex min-w-0 flex-col">
      <div className="quiet-scroll overflow-x-auto">
        <div className="w-max min-w-full">
          {shown.map((line, i) => (
            <span key={i} className={cn("block whitespace-pre", LINE_TONE[line.tone ?? "muted"])}>
              {line.text || " "}
            </span>
          ))}
        </div>
      </div>
      {(hidden > 0 || onOpenInTerminal) && (
        <div className="mt-1.5 flex gap-3.5 border-t border-line-soft pt-1.5 font-sans text-2xs">
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="interactive press cursor-pointer text-ink-2 select-none hover:text-ink"
            >
              {expanded ? "Show less" : `Show ${hidden} more ${hidden === 1 ? "line" : "lines"}`}
            </button>
          )}
          {onOpenInTerminal && (
            <button
              type="button"
              onClick={onOpenInTerminal}
              className="interactive press cursor-pointer select-none hover:text-ink-2"
            >
              Open in terminal
            </button>
          )}
        </div>
      )}
    </BlockDetail>
  );
}

export function LiveOutput({ lines }: { lines: string[] }) {
  return (
    <BlockDetail>
      <div className="flex h-[54px] flex-col justify-end overflow-hidden [mask-image:linear-gradient(to_bottom,transparent_0,black_22px)]">
        {lines.map((line, i) => (
          <span key={i} className={cn("whitespace-pre", i === lines.length - 1 && "text-ink-2")}>
            {line}
            {i === lines.length - 1 && (
              <span className="caret-blink ml-[3px] inline-block h-[11px] w-1.5 translate-y-px bg-ink-3" />
            )}
          </span>
        ))}
      </div>
    </BlockDetail>
  );
}

export function FileList({ files }: { files: { path: string; meta: string }[] }) {
  return (
    <BlockDetail padding="row">
      {files.map((file) => (
        <div key={file.path} className="flex h-6 items-center gap-2">
          <span className="text-ink-2">{file.path}</span>
          <span className="ml-auto font-sans text-ink-4">{file.meta}</span>
        </div>
      ))}
    </BlockDetail>
  );
}

function ConnectorAction({
  connector,
  onToggle,
  onRetry,
}: {
  connector: Connector;
  onToggle: (id: string, enabled: boolean) => void;
  onRetry: (id: string) => void;
}) {
  if (connector.failed || connector.needsSignIn) {
    return (
      <Button
        variant="ghost"
        size="xs"
        className="h-[22px] px-2"
        onClick={() => onRetry(connector.id)}
      >
        {connector.needsSignIn ? "Sign in" : "Retry"}
      </Button>
    );
  }
  return (
    <Switch
      size="sm"
      checked={connector.enabled}
      label={connector.enabled ? `Turn off ${connector.name}` : `Turn on ${connector.name}`}
      onChange={(enabled) => onToggle(connector.id, enabled)}
    />
  );
}

export function ConnectorList({
  groups,
  onToggle,
  onRetry,
}: {
  groups: readonly ConnectorGroup[];
  onToggle?: (id: string, enabled: boolean) => void;
  onRetry?: (id: string) => void;
}) {
  return (
    <BlockDetail prose padding="row" className="flex flex-col gap-1">
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col">
          <span className="flex h-6 items-center text-2xs text-ink-4">{group.label}</span>
          {group.connectors.map((connector) => {
            const detail = (
              <span title={connector.detail} className="min-w-0 truncate text-ink-4">
                {connector.detail}
              </span>
            );
            return (
              <div key={connector.id} className="flex h-7 min-w-0 items-center gap-2">
                <StatusDot tone={connectorTone(connector)} />
                <span
                  title={connector.name}
                  className="max-w-1/2 min-w-0 shrink-0 truncate text-ink-2"
                >
                  {connector.name}
                </span>
                <span className="ml-auto flex min-w-0">{detail}</span>
                {onToggle && onRetry && (
                  <span className="flex w-[64px] shrink-0 justify-end">
                    {connector.busy ? (
                      <Spinner />
                    ) : (
                      <ConnectorAction
                        connector={connector}
                        onToggle={onToggle}
                        onRetry={onRetry}
                      />
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </BlockDetail>
  );
}

function highlighter(term: string): RegExp {
  try {
    return new RegExp(`(${term})`, "gi");
  } catch {
    return new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  }
}

export function GrepMatches({
  term,
  matches,
}: {
  term: string;
  matches: { location: string; line: string }[];
}) {
  const pattern = highlighter(term);
  return (
    <BlockDetail className="px-3 py-1.5">
      {matches.map((match, index) => (
        <div key={`${match.location}-${index}`} className="flex h-[22px] items-center gap-2.5">
          {match.location && (
            <span title={match.location} className="w-[150px] shrink-0 truncate text-ink-4">
              {match.location}
            </span>
          )}
          <span className="truncate whitespace-pre">
            {match.line.split(pattern).map((part, i) =>
              i % 2 === 1 ? (
                <span key={i} className="rounded-[3px] bg-accent-tint px-0.5 text-ink">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </span>
        </div>
      ))}
    </BlockDetail>
  );
}

export function WebResults({
  results,
  onOpen,
}: {
  results: { letter: string; title: string; domain: string; url?: string }[];
  onOpen?: (url: string) => void;
}) {
  return (
    <BlockDetail padding="row" prose>
      {results.map((result) => (
        <button
          key={result.url ?? result.title}
          type="button"
          title={result.url}
          onClick={() => result.url && onOpen?.(result.url)}
          className="interactive press-wide flex h-[26px] w-full cursor-pointer items-center gap-2 text-left select-none [&:hover_.web-title]:text-ink"
        >
          <LogoTile size="xs">{result.letter}</LogoTile>
          <span className="web-title truncate text-xs text-ink-2 transition-colors duration-150">
            {result.title}
          </span>
          <span className="ml-auto shrink-0 text-2xs text-ink-4">{result.domain}</span>
        </button>
      ))}
    </BlockDetail>
  );
}

export function ImagePreview({
  src,
  alt = "",
  onOpen,
}: {
  src?: string;
  alt?: string;
  onOpen?: () => void;
}) {
  const image = src && (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className="block max-h-[220px] max-w-[320px] rounded-chip object-contain shadow-[0_0_0_1px_var(--line)]"
    />
  );
  return (
    <BlockDetail padding="image" className="self-start">
      {image && onOpen ? (
        <button
          type="button"
          aria-label={alt ? `Open ${alt}` : "Open image"}
          onClick={onOpen}
          className="interactive press-large block cursor-pointer rounded-chip select-none"
        >
          {image}
        </button>
      ) : image ? (
        image
      ) : (
        <div className="flex h-[136px] w-[220px] gap-2 rounded-chip bg-surface-raised p-2.5 shadow-[inset_0_0_0_1px_var(--line)]">
          <span className="w-9 rounded-[4px] bg-elevated" />
          <span className="flex flex-1 flex-col gap-1.5">
            <span className="h-2 w-3/5 rounded-[3px] bg-control-off" />
            <span className="flex-1 rounded-[4px] bg-elevated" />
            <span className="h-2 w-2/5 rounded-[3px] bg-control-off" />
          </span>
        </div>
      )}
    </BlockDetail>
  );
}
