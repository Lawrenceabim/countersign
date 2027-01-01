import { call } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type SystemRow = Schemas["SystemRow"];
export type System = Schemas["System"];
export type Version = Schemas["Version"];
export type Stage = System["stage"];
export type Facts = Schemas["Facts"];

export const STAGES = {
  idea: "Idea",
  acquiring: "Building or buying",
  in_use: "In use",
  retired: "Retired",
} as const satisfies Record<Stage, string>;

/** What a version describes: the name of each part, and what to write there. */
export const PARTS = {
  purpose: ["Purpose", "What it does, and what people do with the result."],
  vendor: ["Vendor", "Who supplies it. If you built it yourselves, say so."],
  model: ["Model", "The AI model inside, with its version if you know it."],
  data_used: [
    "Data it uses",
    "Kinds of data, such as names or work history. Don’t paste real data.",
  ],
  people: ["People affected", "Whom its results are about, such as applicants or customers."],
  regions: ["Regions", "Where it is used and where those people are."],
} as const;
export type Part = keyof typeof PARTS;
export const ALL_PARTS = Object.keys(PARTS) as Part[];
export type Description = Record<Part, string>;

const ALL = "/api/v1/organisations/{organisation_id}/systems" as const;
const ONE = `${ALL}/{system_id}` as const;

export const systems = (organisation_id: string) => call("get", ALL, { ids: { organisation_id } });
export const system = (organisation_id: string, system_id: string) =>
  call("get", ONE, { ids: { organisation_id, system_id } });
export const register = (organisation_id: string, body: Schemas["Register"]) =>
  call("post", ALL, { ids: { organisation_id }, body });
export const changeFacts = (organisation_id: string, system_id: string, body: Facts) =>
  call("put", ONE, { ids: { organisation_id, system_id }, body });
export const assignOwner = (organisation_id: string, system_id: string, owner_id: string | null) =>
  call("put", `${ONE}/owner`, { ids: { organisation_id, system_id }, body: { owner_id } });
/** `based_on` is the version that was on the screen. The API refuses if there is a newer one. */
export const describeAgain = (
  organisation_id: string,
  system_id: string,
  body: Description & { based_on: number; reason: string },
) => call("post", `${ONE}/versions`, { ids: { organisation_id, system_id }, body });

/** The parts that differ from the version before. */
export const changedParts = (version: Version, before: Version) =>
  ALL_PARTS.filter((part) => version[part] !== before[part]);

export const missingParts = (version: Version) => ALL_PARTS.filter((part) => !version[part]);
