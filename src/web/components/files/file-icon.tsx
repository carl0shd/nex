import {
  File,
  FileBraces,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType,
  type LucideIcon,
} from "lucide-react";
import { fileKind, type FileKind } from "@/components/files/file-kind";
import { cn } from "@/lib/utils";

const ICONS: Record<FileKind, { icon: LucideIcon; tone: string }> = {
  markdown: { icon: FileText, tone: "text-blue" },
  text: { icon: FileText, tone: "text-ink-3" },
  code: { icon: FileCode, tone: "text-orange" },
  data: { icon: FileBraces, tone: "text-orange" },
  sheet: { icon: FileSpreadsheet, tone: "text-green" },
  image: { icon: FileImage, tone: "text-violet" },
  pdf: { icon: FileType, tone: "text-red" },
  other: { icon: File, tone: "text-ink-4" },
};

export function FileIcon({ path, className }: { path: string; className?: string }) {
  const { icon: Icon, tone } = ICONS[fileKind(path)];
  return (
    <Icon
      aria-hidden
      width={12}
      height={12}
      strokeWidth={2}
      className={cn("shrink-0", tone, className)}
    />
  );
}
