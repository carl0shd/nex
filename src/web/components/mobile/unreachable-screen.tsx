import { Button } from "@/components/atoms/button";
import { GateScreen } from "@/components/mobile/gate-screen";

export function UnreachableScreen({
  checking,
  onRetry,
}: {
  checking: boolean;
  onRetry: () => void;
}) {
  return (
    <GateScreen
      title="Can’t reach your Mac"
      lead="Make sure Nex is open on your Mac and Tailscale is on."
      action={
        <Button
          variant="secondary"
          size="touch"
          className="w-full"
          disabled={checking}
          onClick={onRetry}
        >
          Try again
        </Button>
      }
    />
  );
}
