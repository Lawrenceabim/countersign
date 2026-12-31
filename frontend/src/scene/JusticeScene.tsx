import { type RefObject, useEffect, useRef, useState } from "react";
import type { Scene } from "./justice";
import { LAST_CHAPTER } from "./story";

/**
 * A stage that stays in place while the chapters scroll over it.
 * The 3D code loads after the words, so a slow phone can read the page at once.
 */
export function JusticeScene({ chapters }: { chapters: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const stop = new AbortController();
    let scene: Scene | undefined;

    function follow() {
      const box = chapters.current?.getBoundingClientRect();
      if (!box) return;
      const room = box.height - window.innerHeight;
      if (room > 0) scene?.setTime(Math.min(1, Math.max(0, -box.top / room)) * LAST_CHAPTER);
    }

    import("./justice")
      .then(({ mountJustice }) => canvas.current && mountJustice(canvas.current, stop.signal))
      .then((mounted) => {
        if (!mounted) return;
        if (stop.signal.aborted) {
          mounted.dispose();
          return;
        }
        scene = mounted;
        follow();
        setState("ready");
      })
      .catch(() => {
        // No WebGL or no connection: the page works without the picture.
        if (!stop.signal.aborted) setState("failed");
      });
    window.addEventListener("scroll", follow, { passive: true });
    return () => {
      stop.abort();
      window.removeEventListener("scroll", follow);
      scene?.dispose();
    };
  }, [chapters]);

  if (state === "failed") return null;
  return (
    <canvas
      ref={canvas}
      className={`h-full w-full motion-safe:transition-opacity motion-safe:duration-1000 ${state === "ready" ? "opacity-100" : "opacity-0"}`}
      role="img"
      aria-label="A statue of Lady Justice, blindfolded, with a sword and scales. The scales weigh an AI system against a stack of evidence."
    />
  );
}
