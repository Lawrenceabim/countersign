import { useEffect, useRef, useState } from "react";

/** The 3D code loads after the words, so a slow phone can read the page at once. */
export function CourtroomScene({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let left = false;
    import("./courtroom")
      .then(({ mountCourtroom }) => {
        if (left || !canvas.current) return;
        dispose = mountCourtroom(canvas.current).dispose;
      })
      .catch(() => setFailed(true)); // no WebGL: the page works without the picture
    return () => {
      left = true;
      dispose?.();
    };
  }, []);

  if (failed) return null;
  return (
    <canvas
      ref={canvas}
      className={className}
      role="img"
      aria-label="A courtroom scale weighs an AI system against a growing stack of evidence until it is level."
    />
  );
}
