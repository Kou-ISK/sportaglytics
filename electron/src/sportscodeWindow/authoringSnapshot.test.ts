import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { decodeAuthoringSnapshot } from "./authoringSnapshot";
import { inspectSportscodeWindow } from "./inspection";
it("keeps geometry, identity, rename inputs and raw ordering separate without creating an executable template", () => {
  const bytes = Buffer.from(
    readFileSync(join(__dirname, "authoring.synthetic.b64"), "utf8").trim(),
    "base64",
  );
  const s = decodeAuthoringSnapshot(bytes);
  expect(s.runnable).toBe(false);
  expect(s.buttons[0]).toMatchObject({
    ref: 3,
    identifier: "anchor",
    primaryName: "Same name",
    secondaryName: "Group",
    frame: { x: -1.5, y: 68, width: 131, height: 32 },
    role: "code",
    applyLabelBeforeDeactivations: true,
    sourceTiming: {
      customLeadEnabled: true,
      customLeadSeconds: 3.125,
      lagEnabled: true,
      lagSeconds: 0,
      lagReactive: false,
    },
  });
  expect(s.buttons[1]).toMatchObject({
    ref: 4,
    source: '$s = BUTTON NAME "anchor"\nSHOW $s',
    role: "unsupported",
    applyLabelBeforeDeactivations: false,
  });
  expect(s.buttons[1].sourceTiming).toEqual({
    lagEnabled: false,
    lagSeconds: 1,
  });
  expect(s.diagnostics.omittedButtonFields).not.toContain("m_lagTime");
  expect(s.diagnostics).toMatchObject({
    unsupportedButtonRefs: [4],
    missingFrameRefs: [4],
    linkExecution: "not-mapped",
  });
  expect(s.diagnostics.omittedButtonFields).toContain("m_test_unmapped");
  expect(s.links[0]).toMatchObject({
    from: 3,
    to: 4,
    kind: 2,
    unresolved: false,
  });
  expect(JSON.stringify(inspectSportscodeWindow(bytes))).not.toContain(
    "SHOW $s",
  );
});
