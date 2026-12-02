import { Fragment } from "react";
import { splitUltracode } from "@/lib/ultracode-word";

export function UltracodeText({ text }: { text: string }) {
  return splitUltracode(text).map((segment, index) =>
    segment.ultracode ? (
      <span key={index} className="ultracode-word">
        {segment.text}
      </span>
    ) : (
      <Fragment key={index}>{segment.text}</Fragment>
    ),
  );
}
