import type { ReactNode } from "react";
import { DecisionRecord } from "../components/DecisionRecord";
import { Logo } from "../components/Logo";
import { RiskPyramid } from "../components/RiskPyramid";
import { ServiceStatus } from "../components/ServiceStatus";
import { PARTS } from "../scene/android-story";
import { RISKS } from "../scene/risk-story";
import { ScrollScene } from "../scene/ScrollScene";

/** One screen of words over a scene. */
function Chapter({
  title,
  words = "left",
  children,
}: {
  title: string;
  words?: "left" | "right";
  children: ReactNode;
}) {
  return (
    <div
      className={`gutter flex min-h-svh items-end lg:items-center ${words === "right" ? "lg:justify-end" : ""}`}
    >
      <div className="max-w-[30rem] pb-14 lg:pb-0">
        <h2 className="text-[clamp(2.1rem,4.4vw,3.8rem)]">{title}</h2>
        <p className="mt-4 max-w-[38ch] text-lg text-stone leading-snug lg:mt-6 lg:text-xl">
          {children}
        </p>
      </div>
    </div>
  );
}

const loadJustice = () => import("../scene/justice").then((scene) => scene.mountJustice);
const loadAndroid = () => import("../scene/android").then((scene) => scene.mountAndroid);
const loadRisks = () => import("../scene/risks").then((scene) => scene.mountRisks);

export function StartPage() {
  return (
    <>
      <main>
        <ScrollScene
          title="How a decision is made"
          picture="A statue of Lady Justice, blindfolded, with a sword and scales. The scales weigh an AI system against a stack of evidence."
          load={loadJustice}
        >
          <div className="gutter flex min-h-svh flex-col">
            <header className="flex items-center justify-between py-6 lg:py-8">
              <Logo />
              <a
                href="/organisations"
                className="inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Sign in
              </a>
            </header>
            <div className="mt-auto max-w-[37rem] pb-10 lg:my-auto lg:pb-28">
              <h1 className="text-[clamp(2.7rem,6vw,5.4rem)]">Every AI system gets a hearing</h1>
              <p className="mt-5 max-w-[36ch] text-lg text-stone leading-snug lg:mt-7 lg:text-xl">
                Decide which AI your organisation may use, on what conditions, and prove later why.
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
          <Chapter title="An AI system asks to be used">
            Register what it does, who built it, which data it touches and who it affects.
          </Chapter>
          <Chapter title="Evidence goes on the other side">
            Each safeguard points to the exact version of the document that supports it.
          </Chapter>
          <Chapter title="Someone else signs">
            The person who asks can’t be the person who approves. The reasons stay on record.
          </Chapter>
          <Chapter title="Then the vendor changes the model">
            Countersign knows what each approval rested on. When part of that changes, the approval
            is open again.
          </Chapter>
        </ScrollScene>

        <ScrollScene
          title="What an AI system is made of"
          picture="A dark android head on a pedestal. It opens, and a network of light appears inside, with a ring of records around it."
          load={loadAndroid}
          labels={PARTS}
          words="right"
        >
          <Chapter title="You see the face, not the reasons" words="right">
            It reads applications, answers customers and sorts claims. From the outside, you only
            see what it says.
          </Chapter>
          <Chapter title="So Countersign opens it up" words="right">
            What it is used for, who built it, which model runs inside and which data it works with.
            Each part has its own entry.
          </Chapter>
          <Chapter title="A gap stays a gap" words="right">
            Nobody can say where the data came from? Then the record says so, and an expert has to
            look before anyone approves it.
          </Chapter>
        </ScrollScene>

        <ScrollScene
          title="How risks are managed"
          picture="A round field of metal pins that rises into four peaks, one for each risk. Brass rings press the peaks below a line, until one rises again."
          load={loadRisks}
          labels={RISKS.map((risk) => risk.name)}
        >
          <Chapter title="Every system brings its own risks">
            Each one says who could be harmed and how. These four are invented, for a tool that
            sorts job applications.
          </Chapter>
          <Chapter title="Someone says how much is too much">
            Whatever stands above the line can’t be approved as it is. The glow shows where work is
            left to do.
          </Chapter>
          <Chapter title="Safeguards push the risks down">
            A person reads every rejection. Fewer people can see the data. Each safeguard needs
            evidence that it works.
          </Chapter>
          <Chapter title="Then time passes">
            A review falls due, or a test report no longer fits. A risk can come back, and
            Countersign puts it in front of someone again.
          </Chapter>
        </ScrollScene>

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
