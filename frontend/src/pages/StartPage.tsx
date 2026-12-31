import { useRef } from "react";
import { DecisionRecord } from "../components/DecisionRecord";
import { Logo } from "../components/Logo";
import { RiskPyramid } from "../components/RiskPyramid";
import { ServiceStatus } from "../components/ServiceStatus";
import { JusticeScene } from "../scene/JusticeScene";

/** One chapter for each moment in `scene/story.ts`, after the opening. */
const CHAPTERS = [
  [
    "An AI system asks to be used",
    "Register what it does, who built it, which data it touches and who it affects.",
  ],
  [
    "Evidence goes on the other side",
    "Each safeguard points to the exact version of the document that supports it.",
  ],
  [
    "Someone else signs",
    "The person who asks can’t be the person who approves. The reasons stay on record.",
  ],
  [
    "Then the vendor changes the model",
    "Countersign knows what each approval rested on. When part of that changes, the approval is open again.",
  ],
] as const;

export function StartPage() {
  const chapters = useRef<HTMLElement>(null);
  return (
    <>
      <main>
        <section ref={chapters} className="relative" aria-label="How a decision is made">
          <div className="sticky top-0 h-svh overflow-hidden">
            <JusticeScene chapters={chapters} />
            {/* Keeps the words readable over the scene. */}
            <div className="absolute inset-0 bg-linear-to-t from-35% from-night/95 to-60% to-transparent lg:bg-linear-to-r lg:from-15% lg:from-night/80 lg:to-55%" />
          </div>

          <div className="-mt-[100svh] relative">
            <div className="gutter flex min-h-svh flex-col">
              <header className="flex items-center justify-between py-6 lg:py-8">
                <Logo />
                <a
                  href="/account"
                  className="inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
                >
                  Sign in
                </a>
              </header>
              <div className="mt-auto max-w-[37rem] pb-10 lg:my-auto lg:pb-28">
                <h1 className="text-[clamp(2.7rem,6vw,5.4rem)]">Every AI system gets a hearing</h1>
                <p className="mt-5 max-w-[36ch] text-lg text-stone leading-snug lg:mt-7 lg:text-xl">
                  Decide which AI your organisation may use, on what conditions, and prove later
                  why.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 lg:mt-9">
                  <a
                    href="#record"
                    className="inline-flex min-h-12 items-center bg-bone px-6 font-semibold text-ink transition-colors hover:bg-white"
                  >
                    See a decision record
                  </a>
                  <p className="text-stone">or scroll to follow one case</p>
                </div>
              </div>
            </div>
            {CHAPTERS.map(([title, text]) => (
              <div key={title} className="gutter flex min-h-svh items-end lg:items-center">
                <div className="max-w-[30rem] pb-14 lg:pb-0">
                  <h2 className="text-[clamp(2.1rem,4.4vw,3.8rem)]">{title}</h2>
                  <p className="mt-4 max-w-[38ch] text-lg text-stone leading-snug lg:mt-6 lg:text-xl">
                    {text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="record" className="relative bg-umber">
          <div className="gutter grid items-center gap-12 py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-20 lg:py-32">
            <div>
              <h2 className="text-[clamp(2.1rem,4.4vw,3.6rem)]">
                An answer you can show an auditor
              </h2>
              <p className="mt-6 max-w-[44ch] text-lg text-stone">
                Every decision becomes one page: what was approved, for whom, until when, on which
                facts, and by whom. Nobody can edit it afterwards. A new decision replaces it.
              </p>
            </div>
            <DecisionRecord />
          </div>
        </section>

        <section className="bg-night">
          <div className="gutter grid items-center gap-12 py-20 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:py-32">
            <RiskPyramid />
            <div className="max-lg:order-first">
              <h2 className="text-[clamp(2.1rem,4.4vw,3.6rem)]">Know where each system stands</h2>
              <p className="mt-6 max-w-[44ch] text-lg text-stone">
                Each system sits at the highest EU AI Act level that a reviewer has confirmed, next
                to the article that put it there. Copper means that something is still open. These
                systems are invented examples.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-walnut border-t bg-night">
        <div className="gutter flex flex-wrap items-center justify-between gap-x-10 gap-y-5 py-10 text-[15px] text-stone">
          <span className="text-bone">
            <Logo />
          </span>
          <p className="max-w-[60ch]">
            In development. This page describes the planned product. It is not legal advice and does
            not certify compliance.
          </p>
          <ServiceStatus />
        </div>
      </footer>
    </>
  );
}
