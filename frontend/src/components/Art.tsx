import android from "../art/android.webp";
import parts from "../art/android-open.webp";
import columns from "../art/columns.webp";
import documents from "../art/documents.webp";
import hall from "../art/hall.webp";
import justice from "../art/justice.webp";
import portrait from "../art/portrait.webp";
import scales from "../art/scales.webp";
import sword from "../art/sword.webp";

/**
 * Pictures of the courtroom for the signed-in pages. They say nothing that the words don't, so a
 * screen reader skips them. Small screens and paper don't get them: no browser loads the picture
 * of an element that isn't displayed.
 */
const BANDS = { justice, android, documents, columns, sword };
export type BandName = keyof typeof BANDS;

const picture = (address: string) => ({ backgroundImage: `url("${address}")` });

/** Behind the title of a page. Each part of the product has its own. */
export const Band = ({ name }: { name: BandName }) => (
  <div aria-hidden="true" className="art-band">
    <div style={picture(BANDS[name])} />
  </div>
);

const FILLERS = { scales, statue: portrait };

/**
 * Takes the space that a short column leaves beside a long one. Its parent has to be a flex column.
 * If there is too little space, nothing shows.
 */
export const Filler = ({ name }: { name: keyof typeof FILLERS }) => (
  <div aria-hidden="true" className="art-space max-lg:hidden">
    <div className="art-thing" style={picture(FILLERS[name])} />
  </div>
);

/** The same, but always with its own height. */
export const Still = ({ name }: { name: keyof typeof FILLERS }) => (
  <div aria-hidden="true" className="art-thing h-80 max-lg:hidden" style={picture(FILLERS[name])} />
);

/** At the end of a page that is shorter than the window. */
export const Hall = () => (
  <div aria-hidden="true" className="art-space">
    <div className="art-hall" style={picture(hall)} />
  </div>
);

/** An AI system, taken apart. It stays in view beside a long form. */
export const Parts = () => (
  <div aria-hidden="true" className="max-lg:hidden">
    <div className="art-parts" style={picture(parts)} />
  </div>
);
