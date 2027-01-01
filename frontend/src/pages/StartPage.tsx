import type { ReactNode } from "react";
import { Copyright } from "../components/Copyright";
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

const NOW = [
  ["A register of AI systems", "What each one does, who supplies it, and who looks after it."],
  ["Written reviews", "What could go wrong, for whom, and questions from a second person."],
  ["EU AI Act levels", "Guided questions suggest a level. A person confirms it, never an AI."],
  ["Safeguards and evidence", "What protects people, and a link to the document that shows it."],
  ["Conditions", "An approval names what still has to be done, by whom and by when."],
  ["Approvals with a record", "Someone else decides. The record keeps what it was based on."],
  ["Warnings after a change", "When a system changes, its approval asks for a second look."],
  ["A history you can trust", "Every change of a description is a new version. Old ones stay."],
  ["People with clear roles", "Five roles decide who may do what, and who may only read."],
  ["An audit log you can search", "Who did what and when. Nobody can edit or delete an entry."],
  ["Separate organisations", "The database itself keeps them apart, not only the program."],
] as const;
const NEXT = [
  ["Uploaded files", "Evidence that Countersign keeps itself, so that it can’t change later."],
  ["Incidents", "What went wrong with a system, and what was done about it."],
] as const;

function Steps({ title, steps }: { title: string; steps: readonly (readonly string[])[] }) {
  return (
    <div>
      <h3 className="font-semibold text-xl">{title}</h3>
      <dl className="mt-5 border-walnut border-t">
        {steps.map(([name, words]) => (
          <div key={name} className="border-walnut border-b py-4">
            <dt className="font-semibold">{name}</dt>
            <dd className="mt-1 text-stone">{words}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const loadJustice = () => import("../scene/justice").then((scene) => scene.mountJustice);
const loadAndroid = () => import("../scene/android").then((scene) => scene.mountAndroid);
const loadRisks = () => import("../scene/risks").then((scene) => scene.mountRisks);

const FOOTER = [
  {
    title: "Product",
    links: [
      ["What works today", "#today"],
      ["A sample decision", "#record"],
      ["Demo", "/demo"],
      ["Sign in", "/organisations"],
    ],
  },
  {
    title: "Bimbo Lawrence Damitan",
    links: [
      ["Website", "https://lawrenceabim.com"],
      ["GitHub", "https://github.com/Lawrenceabim"],
      ["LinkedIn", "https://www.linkedin.com/in/bimbo-lawrence/"],
    ],
  },
] as const;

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
              <p className="mt-5 max-w-[40ch] text-lg text-stone leading-snug lg:mt-7 lg:text-xl">
                For organisations that use AI, bought or built. Decide which systems you allow and
                on what conditions, and prove later why.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 lg:mt-9">
                <a
                  href="/demo"
                  className="inline-flex min-h-12 items-center bg-bone px-6 font-semibold text-ink transition-colors hover:bg-white"
                >
                  Look around the demo
                </a>
                <p className="text-stone">or scroll to follow one case</p>
              </div>
              <p className="mt-6 text-[15px] text-stone">
                The demo needs no account, and everything in it is invented.{" "}
                <a href="#today" className="text-bone underline underline-offset-4">
                  See what works today
                </a>
              </p>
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

        <section id="record" className="relative scroll-mt-4 bg-umber">
          <div className="gutter grid items-center gap-12 py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-20 lg:py-32">
            <div>
              <h2 className="text-[clamp(2.1rem,4.4vw,3.6rem)]">
                An answer you can show an auditor
              </h2>
              <p className="mt-6 max-w-[44ch] text-lg text-stone">
                Every decision becomes one page: what was approved, for whom, until when, on which
                facts, and by whom. Nobody can edit it. A new decision replaces it and the old one
                stays readable.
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
                The EU AI Act sorts AI by what it is used for. The more harm a use can do, the more
                duties come with it, and a few uses are banned.
              </p>
              <p className="mt-4 max-w-[44ch] text-lg text-stone">
                Countersign suggests a level from your answers, with the article behind it, and a
                reviewer confirms it. Copper means that something is still open. These systems are
                invented.
              </p>
            </div>
          </div>
        </section>

        <section id="today" className="bg-umber">
          <div className="gutter py-20 lg:py-32">
            <h2 className="text-[clamp(2.1rem,4.4vw,3.6rem)]">What works today</h2>
            <p className="mt-6 max-w-[56ch] text-lg text-stone">
              The story above shows where Countersign is going. It is built in steps, and each step
              is tested before the next one starts.
            </p>
            <div className="mt-12 grid gap-x-20 gap-y-14 lg:grid-cols-2">
              <Steps title="You can use this now" steps={NOW} />
              <Steps title="This comes next" steps={NEXT} />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-walnut border-t bg-night">
        <div className="gutter grid gap-x-16 gap-y-9 py-11 text-[15px] text-stone md:grid-cols-[1.5fr_1fr]">
          <div>
            <span className="inline-block text-bone">
              <Logo />
            </span>
            <p className="mt-5 max-w-[52ch]">
              Countersign gives no legal advice and doesn’t certify compliance. It doesn’t monitor
              AI models while they run.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8">
            {FOOTER.map(({ title, links }) => (
              <div key={title}>
                <h2 className="mb-1.5 font-sans text-[15px]">{title}</h2>
                <ul>
                  {links.map(([name, address]) => (
                    <li key={name}>
                      <a
                        href={address}
                        className="inline-flex min-h-9 items-center font-semibold text-bone underline-offset-4 hover:underline"
                      >
                        {name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="gutter pb-8">
          <div className="flex flex-wrap justify-between gap-x-10 gap-y-3 border-walnut border-t pt-5 text-[15px] text-stone">
            <Copyright />
            <ServiceStatus />
          </div>
        </div>
      </footer>
    </>
  );
}
