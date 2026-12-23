import { expect, test } from "bun:test";

import { objWriter, parseSiteObj, replaceSiteObjects } from "./parcel-site-obj";

test("rebases neighboring object indices while preserving manually edited vertices and faces", () => {
  const source = objWriter();
  source.add(
    "road",
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
    [[0, 1, 2]],
  );
  source.add(
    "building-1_floor",
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 1, 1],
    ],
    [[0, 1, 2]],
  );
  source.add(
    "building-1_roof",
    [
      [0, 2, 0],
      [1, 2, 0],
      [0, 2, 1],
    ],
    [[0, 1, 2]],
  );
  source.add(
    "building-2_manual",
    [
      [2, 1.125, 3],
      [3, 1, 3],
      [2, 1, 4],
    ],
    [[2, 0, 1]],
  );
  const objects = parseSiteObj(source.text());
  const edited = replaceSiteObjects(objects, "building-1_", (output) => {
    output.add(
      "building-1_floor",
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [[0, 1, 2, 3]],
    );
  });
  const result = parseSiteObj(edited);
  expect([...result.keys()]).toEqual(["road", "building-1_floor", "building-2_manual"]);
  expect(result.get("road")).toEqual(objects.get("road"));
  expect(result.get("building-2_manual")).toEqual(objects.get("building-2_manual"));
  expect(edited).toContain("f 10 8 9");
});

test("rejects cross-object faces rather than changing the neighbor mesh", () => {
  expect(() => parseSiteObj("o first\nv 0 0 0\no second\nv 1 1 1\nv 2 2 2\nf 1 2 3\n")).toThrow(
    "Invalid exported site OBJ record",
  );
});
