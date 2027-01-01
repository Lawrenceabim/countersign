import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * The title of a page, also for the browser's tab. After a click on a link it takes the focus,
 * because a browser does nothing by itself when only a part of the page changes. A screen reader
 * then reads the new title, and the next Tab continues from there.
 */
export function PageHeading({ children, above }: { children: string; above?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();
  useEffect(() => {
    document.title = `${children} · Countersign`;
  }, [children]);
  useEffect(() => {
    if (key === "default") return; // the first page, which the browser has announced
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [key]);
  return (
    <>
      {above && <p className="mb-1 text-lg text-stone">{above}</p>}
      <h1
        ref={heading}
        tabIndex={-1}
        className="break-words text-[clamp(2.2rem,4vw,3.2rem)] outline-none lg:max-w-[42rem]"
      >
        {children}
      </h1>
    </>
  );
}
