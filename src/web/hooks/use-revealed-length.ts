import { useEffect, useRef, useState } from "react";

const SMOOTHING_FRAMES = 6;

export function useRevealedLength(text: string, live: boolean): number {
  const length = text.length;
  const [revealed, setRevealed] = useState(live ? 0 : length);
  const [shownLive, setShownLive] = useState(live);
  if (shownLive !== live) {
    setShownLive(live);
    setRevealed(length);
  }
  const position = useRef(revealed);
  const target = useRef(length);
  const frame = useRef(0);
  const wasLive = useRef(live);

  useEffect(() => {
    target.current = length;
    position.current = Math.min(position.current, length);
    const resumed = live && !wasLive.current;
    wasLive.current = live;
    if (!live || resumed) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      position.current = length;
      return;
    }
    if (frame.current || position.current >= length) return;
    const step = () => {
      const goal = target.current;
      const next = Math.min(
        goal,
        position.current + Math.ceil((goal - position.current) / SMOOTHING_FRAMES),
      );
      position.current = next;
      setRevealed(next);
      frame.current = next < goal ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
  }, [length, live]);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  return live ? Math.min(revealed, length) : length;
}
