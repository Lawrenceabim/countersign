/**
 * Reads the statue. The file is made by the scripts in `sculpture/`.
 * Numbers are stored as steps from the one before, one byte plane after another,
 * so that gzip can shrink the file to under 1 MB without a decoder in WebAssembly.
 */
export type Sculpture = {
  position: Float32Array;
  index: Uint32Array;
  /** How much of the sky each point sees, 0 to 1. It darkens the folds. */
  light: Float32Array;
  part: Uint8Array;
};

export const Part = { skin: 0, robe: 1, hair: 2, blindfold: 3, sash: 4, belt: 5 } as const;

const HEADER = 36;

export function readSculpture(data: ArrayBuffer): Sculpture {
  const view = new DataView(data);
  if (view.getUint32(0, false) !== 0x43534d31) throw new Error("This is not a sculpture file");
  const points = view.getUint32(4, true);
  const triangles = view.getUint32(8, true);
  const bounds = Array.from({ length: 6 }, (_, i) => view.getFloat32(12 + i * 4, true));
  const bytes = new Uint8Array(data);
  let offset = HEADER;

  function steps(count: number, write: (i: number, value: number) => void) {
    let value = 0;
    for (let i = 0; i < count; i++) {
      const at = offset + i;
      const z =
        (bytes[at] as number) |
        ((bytes[at + count] as number) << 8) |
        ((bytes[at + 2 * count] as number) << 16);
      value += z & 1 ? -((z + 1) >> 1) : z >> 1;
      write(i, value);
    }
    offset += 3 * count;
  }

  const position = new Float32Array(points * 3);
  for (let axis = 0; axis < 3; axis++) {
    const low = bounds[axis] as number;
    const size = ((bounds[axis + 3] as number) - low) / 65535;
    steps(points, (i, value) => {
      position[i * 3 + axis] = low + value * size;
    });
  }
  const light = Float32Array.from(bytes.subarray(offset, offset + points), (v) => v / 255);
  offset += points;
  const part = bytes.slice(offset, offset + points);
  offset += points;
  const index = new Uint32Array(triangles * 3);
  steps(index.length, (i, value) => {
    index[i] = value;
  });
  return { position, index, light, part };
}
