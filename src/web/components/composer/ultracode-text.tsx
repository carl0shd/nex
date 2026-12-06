import { Fragment } from "react";
import { SparkleWord } from "@/components/atoms/sparkle-word";
import { splitUltracode } from "@/lib/ultracode-word";

export function UltracodeText({ text }: { text: string }) {
  return splitUltracode(text).map((segment, index) =>
    segment.ultracode ? (
      <SparkleWord key={index}>{segment.text}</SparkleWord>
    ) : (
      <Fragment key={index}>{segment.text}</Fragment>
    ),
  );
}
