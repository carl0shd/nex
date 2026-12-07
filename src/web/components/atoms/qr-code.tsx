import { useMemo } from "react";
import QRCode from "qrcode";
import markUrl from "@/assets/brand/nex-mark.webp";
import { cn } from "@/lib/utils";

const QUIET_ZONE = 3;
const LOGO_SHARE = 0.24;
const MARK_RATIO = 360 / 434;

interface QrLayout {
  path: string;
  size: number;
  logo: { start: number; cells: number };
}

function layout(value: string): QrLayout {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "H" });
  const count = modules.size;
  const cells = Math.ceil(count * LOGO_SHARE) | 1;
  const start = (count - cells) / 2;
  const underLogo = (row: number, column: number) =>
    row >= start - 1 && row <= start + cells && column >= start - 1 && column <= start + cells;
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (!modules.get(row, column) || underLogo(row, column)) continue;
      path += `M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
    }
  }
  return { path, size: count + QUIET_ZONE * 2, logo: { start: start + QUIET_ZONE, cells } };
}

export function QrCode({
  value,
  size = 168,
  className,
}: {
  value: string;
  size?: number;
  className?: string;
}) {
  const qr = useMemo(() => layout(value), [value]);
  const markHeight = qr.logo.cells * 0.8;
  const markWidth = markHeight * MARK_RATIO;
  return (
    <svg
      role="img"
      aria-label={`QR code for ${value}`}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      className={cn("shrink-0 bg-qr-paper text-qr-ink", className)}
    >
      <path d={qr.path} fill="currentColor" />
      <image
        href={markUrl}
        className="brightness-0"
        x={qr.logo.start + (qr.logo.cells - markWidth) / 2}
        y={qr.logo.start + (qr.logo.cells - markHeight) / 2}
        width={markWidth}
        height={markHeight}
      />
    </svg>
  );
}
