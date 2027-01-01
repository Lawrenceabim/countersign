import { useEffect, useRef, useState } from "react";
import picture from "../art/portrait.webp";
import type { Scene } from "../scene/stage";

/** Width by height of the picture. `sculpture/pictures.mjs` makes it from the same scene. */
const ASPECT = 1040 / 1080;

/** Whether the statue can move here without slowing down the form beside it. */
function canMove(): boolean {
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (
    !window.matchMedia?.("(min-width: 1024px) and (prefers-reduced-motion: no-preference)").matches
  )
    return false;
  if (device.connection?.saveData) return false;
  if ((device.deviceMemory ?? 8) < 4 || (device.hardwareConcurrency ?? 8) < 4) return false;
  // Without a graphics chip the browser would draw with the processor.
  const options = { failIfMajorPerformanceCaveat: true };
  const context = document
    .createElement("canvas")
    .getContext("webgl2", options) as WebGL2RenderingContext | null;
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!context;
}

/**
 * Lady Justice beside a form. A picture shows at once. The same scene in 3D takes its place when it
 * has loaded, and then follows the mouse. If anything is against that, the picture stays.
 */
export function LiveJustice() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!canMove()) return;
    const stop = new AbortController();
    let scene: Scene | undefined;
    async function start() {
      try {
        const { mountJustice } = await import("../scene/justice");
        if (stop.signal.aborted || !canvas.current) return;
        const mounted = await mountJustice({
          canvas: canvas.current,
          labels: [],
          signal: stop.signal,
          portrait: { aspect: ASPECT },
        });
        if (stop.signal.aborted) return mounted.dispose();
        scene = mounted;
        setReady(true);
      } catch {
        // The picture is still there.
      }
    }
    // First the form, then the statue.
    const wait = window.setTimeout(start, 300);
    return () => {
      window.clearTimeout(wait);
      stop.abort();
      scene?.dispose();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="sticky top-0 hidden h-svh bg-center bg-cover bg-night lg:block"
      style={{ backgroundImage: `url("${picture}")` }}
    >
      <canvas
        ref={canvas}
        className={`size-full touch-pan-y transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
