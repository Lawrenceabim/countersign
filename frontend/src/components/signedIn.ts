import { createContext, useContext } from "react";
import type { User } from "../api/account";
import type { ApiError } from "../api/client";
import type { Organisation } from "../api/organisations";

type SignedIn = {
  user: User;
  organisations: Organisation[];
  /** Asks the API again, for example after someone has left an organisation. */
  reload: () => Promise<void>;
  /** Shows the sign-in form. */
  end: () => void;
  /** Turns whatever went wrong into words, and notices when the session or a right is gone. */
  fail: (reason: unknown) => ApiError;
};

export const SignedInContext = createContext<SignedIn | null>(null);
export const OrganisationContext = createContext<Organisation | null>(null);

function need<T>(value: T | null, where: string): T {
  if (value === null) throw new Error(`This only works ${where}`);
  return value;
}
/** For every page behind the sign-in form. */
export const useSignedIn = () => need(useContext(SignedInContext), "behind SignedInLayout");
/** For every page inside one organisation. */
export const useOrganisation = () =>
  need(useContext(OrganisationContext), "inside OrganisationLayout");
