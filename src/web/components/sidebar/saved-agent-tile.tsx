import {
  BookOpen,
  Bot,
  Bug,
  Calendar,
  ChartLine,
  Clock,
  CreditCard,
  Database,
  FileText,
  GitPullRequest,
  Inbox,
  LifeBuoy,
  Mail,
  Megaphone,
  MessageSquare,
  Newspaper,
  Package,
  Palette,
  PenLine,
  Receipt,
  Search,
  Shield,
  ShoppingCart,
  SquareTerminal,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { WORKSPACE_ICONS } from "@/lib/workspace-icons";
import { cn } from "@/lib/utils";

const AGENT_ICONS: Record<string, LucideIcon> = {
  ...WORKSPACE_ICONS,
  "book-open": BookOpen,
  bug: Bug,
  calendar: Calendar,
  "chart-line": ChartLine,
  clock: Clock,
  "credit-card": CreditCard,
  database: Database,
  "file-text": FileText,
  "git-pull-request": GitPullRequest,
  inbox: Inbox,
  "life-buoy": LifeBuoy,
  mail: Mail,
  megaphone: Megaphone,
  "message-square": MessageSquare,
  newspaper: Newspaper,
  package: Package,
  palette: Palette,
  "pen-line": PenLine,
  receipt: Receipt,
  search: Search,
  shield: Shield,
  "shopping-cart": ShoppingCart,
  terminal: SquareTerminal,
  users: Users,
  wrench: Wrench,
};

const SIZE = {
  16: { tile: "size-4 rounded-[4px]", glyph: 10 },
  18: { tile: "size-[18px] rounded-[5px]", glyph: 11 },
  22: { tile: "size-[22px] rounded-chip", glyph: 13 },
} as const;

export function SavedAgentTile({
  icon,
  color,
  size = 18,
  className,
}: {
  icon: string;
  color: string;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const Icon = AGENT_ICONS[icon] ?? Bot;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center bg-elevated text-ink-3 shadow-[inset_0_0_0_1px_var(--line)]",
        SIZE[size].tile,
        className,
      )}
      style={color ? { color } : undefined}
    >
      <Icon width={SIZE[size].glyph} height={SIZE[size].glyph} strokeWidth={2} aria-hidden />
    </span>
  );
}
