import { RiskPyramid } from "../components/RiskPyramid";
import { ServiceStatus } from "../components/ServiceStatus";
import { CourtroomScene } from "../scene/CourtroomScene";

const STEPS = [
  ["Register", "Describe the system, its vendor, its data and the people it affects."],
  ["Classify", "See which EU AI Act rule applies and why. A reviewer confirms it."],
  ["Safeguard", "Assign controls and attach the exact documents that support them."],
  ["Countersign", "A second person approves, sets conditions or says no."],
] as const;

export function StartPage() {
  return (
    <>
      <header className="relative isolate overflow-hidden bg-cobalt text-white">
        <CourtroomScene className="absolute inset-0 -z-10 h-full w-full max-lg:top-auto max-lg:bottom-0 max-lg:h-[26rem]" />
        <div className="gutter flex min-h-[min(54rem,100svh)] flex-col max-lg:pb-[24rem]">
          <div className="flex items-center gap-2.5 py-4">
            <img src="./icon.svg" alt="" width="30" height="28" />
            <span className="display text-xl">Countersign</span>
          </div>
          <div className="my-auto max-w-[35rem] py-10">
            <p className="font-semibold text-lg">AI governance and risk management</p>
            <h1 className="display mt-3 text-[clamp(2.6rem,5.6vw,4.9rem)]">
              Put your AI systems before the bench
            </h1>
            <p className="mt-6 max-w-[34ch] text-xl leading-snug">
              Weigh each one against its evidence. A second person signs, and the reasons stay on
              record.
            </p>
            <a
              href="#how"
              className="mt-8 inline-flex min-h-13 items-center rounded bg-signal px-6 font-semibold text-ink"
            >
              See how it works
            </a>
          </div>
        </div>
      </header>

      <main>
        <section id="how" className="gutter py-14 lg:py-20">
          <h2 className="display max-w-[20ch] text-[clamp(1.9rem,4vw,2.9rem)]">
            From “can we use this?” to an answer you can defend
          </h2>
          <ol className="mt-11 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([name, text]) => (
              <li key={name} className="border-cobalt border-t-6 pt-3.5">
                <strong className="display text-xl">{name}</strong>
                <p className="mt-1.5">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-cobalt text-white">
          <div className="gutter grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16 lg:py-20">
            <RiskPyramid />
            <div>
              <h2 className="display text-[clamp(1.9rem,4vw,2.9rem)]">
                Every AI system has a place in the law
              </h2>
              <p className="mt-5 max-w-[52ch] text-lg">
                Each system sits at the highest EU AI Act level found, with the article that put it
                there. Yellow means that something is still open. These systems are invented
                examples.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-signal">
          <div className="gutter grid items-center gap-6 py-14 lg:grid-cols-2 lg:gap-16 lg:py-20">
            <h2 className="display text-[clamp(1.9rem,4vw,2.9rem)]">
              The vendor changes the model. Your approval notices.
            </h2>
            <p className="text-lg">
              Each decision remembers the model, data, safeguards and documents it rested on. When
              one of them moves, Countersign shows which approval is affected and asks for a new
              decision.
            </p>
          </div>
        </section>
      </main>

      <footer className="gutter flex flex-wrap justify-between gap-x-8 gap-y-2 py-7 text-sm">
        <p>
          In development: this page describes the planned product. It is not legal advice and does
          not certify compliance.
        </p>
        <ServiceStatus />
      </footer>
    </>
  );
}
