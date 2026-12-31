import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Mount, Scene } from "./stage";

type Props = {
  /** What the section is about, for screen readers. */
  title: string;
  /** Describes the picture. */
  picture: string;
  /** Loads the 3D code. It runs when the section is almost in view. */
  load: () => Promise<(mount: Mount) => Promise<Scene>>;
  /** Words that point at things in the scene. */
  labels?: readonly string[];
  words?: "left" | "right";
  /** Each child is one chapter and one screen of scrolling. */
  children: ReactNode[];
};

const SHADE = {
  left: "lg:bg-linear-to-r",
  right: "lg:bg-linear-to-l",
};

/**
 * A stage that stays in place while its chapters scroll over it.
 * The 3D code loads after the words, so a slow phone can read the page at once.
 */
export function ScrollScene({
  title,
  picture,
  load,
  labels = [],
  words = "left",
  children,
}: Props) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const loader = useRef(load);
  const last = children.length - 1;

  useEffect(() => {
    const stop = new AbortController();
    let scene: Scene | undefined;

    function follow() {
      const box = section.current?.getBoundingClientRect();
      if (!box) return;
      const room = box.height - window.innerHeight;
      if (room > 0) scene?.setTime(Math.min(1, Math.max(-1 / last, -box.top / room)) * last);
    }

    async function start() {
      try {
        const mount = await loader.current();
        if (stop.signal.aborted || !canvas.current) return;
        const names = Array.from(list.current?.children ?? []) as HTMLElement[];
        const mounted = await mount({
          canvas: canvas.current,
          labels: names,
          signal: stop.signal,
        });
        if (stop.signal.aborted) {
          mounted.dispose();
          return;
        }
        scene = mounted;
        follow();
        setState("ready");
      } catch {
        // No WebGL or no connection: the page works without the picture.
        if (!stop.signal.aborted) setState("failed");
      }
    }

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        near.disconnect();
        start();
      },
      { rootMargin: "100% 0px" },
    );
    if (section.current) near.observe(section.current);
    window.addEventListener("scroll", follow, { passive: true });
    return () => {
      stop.abort();
      near.disconnect();
      window.removeEventListener("scroll", follow);
      scene?.dispose();
    };
  }, [last]);

  return (
    <section ref={section} className="relative" aria-label={title}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {state !== "failed" && (
          <canvas
            ref={canvas}
            className={`h-full w-full motion-safe:transition-opacity motion-safe:duration-1000 ${state === "ready" ? "opacity-100" : "opacity-0"}`}
            role="img"
            aria-label={picture}
          />
        )}
        {/* Keeps the words readable over the scene. */}
        <div
          className={`absolute inset-0 bg-linear-to-t from-35% from-night/95 to-60% to-transparent lg:from-15% lg:from-night/80 lg:to-55% ${SHADE[words]}`}
        />
        <ul ref={list} className={state === "ready" ? "" : "hidden"}>
          {labels.map((label) => (
            <li key={label} className="absolute top-0 left-0 opacity-0">
              <span className="-translate-x-1/2 absolute bottom-0 flex w-max max-w-21 flex-col items-center text-center font-medium text-xs leading-tight [text-shadow:0_0_8px_var(--color-night),0_0_3px_var(--color-night)] lg:max-w-none lg:text-base">
                {label}
                <span className="mt-1.5 h-6 w-px bg-bone lg:h-10" />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="-mt-[100svh] relative">{children}</div>
    </section>
  );
}
