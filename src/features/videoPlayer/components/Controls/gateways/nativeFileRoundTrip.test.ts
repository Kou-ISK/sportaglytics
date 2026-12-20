import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { makeNativeDraft } from "../../../../../../electron/src/sportscodeWindow/nativeDraft";
import { isCodingPanelWindowCommand } from "../../../../../types/ipc/codingPanelWindow";
import { normalizeAppSettings } from "../../../../../types/settings/normalizers";
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from "./codeWindowRuntimeFileGateway";

const bytes = Buffer.from(
  readFileSync(
    resolve("electron/src/sportscodeWindow/authoring.synthetic.b64"),
    "utf8",
  ),
  "base64",
);
const draft = () => makeNativeDraft(bytes, "合成テスト");
const wire = (v: unknown) => JSON.parse(JSON.stringify(v));

it("imports without any action, label, active link or hotkey, keeping bounds and ordered raw origins", () => {
  const d = draft(),
    [a, b] = d.layout.buttons;
  expect(d.layout.id).toBe(draft().layout.id);
  expect(a).toMatchObject({
    id: "native-ref-3",
    type: "native",
    x: 0,
    y: 68,
    nativeOrigin: { ref: 3, frame: { x: -1.5 }, role: "code" },
  });
  expect(b).toMatchObject({
    id: "native-ref-4",
    type: "native",
    nativeOrigin: { role: "unsupported" },
  });
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  expect(a.name).toBe(b.name);
  expect(d.layout.buttonLinks).toBeUndefined();
  expect(d.layout.buttons.map((x) => x.hotkey)).toEqual([undefined, undefined]);
  expect(d.layout.nativeDraft).toMatchObject({
    offsetX: 1.5,
    offsetY: 0,
    fallbackRefs: [4],
    links: [{ from: 3, to: 4, kind: 2 }],
  });
  expect(isCodeWindowFilePayload(d)).toBe(true);
});
it("preserves deliberate blanks, exact source text, script IDs and native origins across IPC, settings and disk round trips", () => {
  const { layout } = draft();
  layout.buttons[0].name = "";
  layout.buttons[0].scriptIdentifier = "";
  layout.buttons[0].scriptSource = "";
  layout.buttons[1].scriptSource =
    ' \r\n$TEST = BUTTON NAME "a"\r\nSHOW $TEST\r\n';
  expect(
    isCodingPanelWindowCommand({ type: "save-layout", layout, saveAs: true }),
  ).toBe(true);
  const settings = normalizeAppSettings({
    codingPanel: { activeCodeWindowId: layout.id, codeWindows: [layout] },
  });
  const restored = settings.codingPanel?.codeWindows?.find(
    (l) => l.id === layout.id,
  );
  expect(wire(restored)).toEqual(wire(layout));
  const saved = wire(createCodeWindowFilePayload(restored!));
  expect(saved.version).toBe(4);
  expect(isCodeWindowFilePayload(saved)).toBe(true);
  expect(saved.layout.buttons[0]).toMatchObject({
    name: "",
    scriptIdentifier: "",
    scriptSource: "",
  });
  expect(saved.layout.buttons[0].nativeOrigin.sourceTiming).toEqual({
    customLeadEnabled: true,
    customLeadSeconds: 3.125,
    lagEnabled: true,
    lagSeconds: 0,
    lagReactive: false,
  });
  expect(saved.layout.buttons[1].nativeOrigin.sourceTiming).toEqual({
    lagEnabled: false,
    lagSeconds: 1,
  });
  expect(saved.layout.buttons[1].scriptSource).toBe(
    layout.buttons[1].scriptSource,
  );
});
it("rejects legacy downgrade, runnable origin masquerading as action, duplicate refs, active native links and hotkeys", () => {
  for (const version of [1, 2, 3])
    expect(isCodeWindowFilePayload({ ...draft(), version })).toBe(false);
  const { layout } = draft(),
    [a, b] = layout.buttons;
  for (const buttons of [
    [{ ...a, type: "action" }, b],
    [a, { ...b, nativeOrigin: a.nativeOrigin }],
    [{ ...a, hotkey: "A" }, b],
    [{ ...a, nativeOrigin: undefined }, b],
  ]) {
    expect(
      isCodeWindowFilePayload({ version: 4, layout: { ...layout, buttons } }),
    ).toBe(false);
  }
  expect(
    isCodeWindowFilePayload({
      version: 4,
      layout: {
        ...layout,
        buttonLinks: [
          { id: "x", fromButtonId: a.id, toButtonId: b.id, type: "activate" },
        ],
      },
    }),
  ).toBe(false);
});

it("rejects invalid source timing without making the buttons actionable", () => {
  const saved = wire(draft());
  saved.layout.buttons[0].nativeOrigin.sourceTiming.lagEnabled = "true";
  expect(isCodeWindowFilePayload(saved)).toBe(false);
});

it("never invents a native geometry or nonblank name for an unplaceable rectangle", () => {
  const { "empty-oversize": fallback, "negative-width": negative } = JSON.parse(
    readFileSync(
      resolve("electron/src/testing/native-frame-cases.json"),
      "utf8",
    ),
  ) as Record<string, string>;
  const { layout } = makeNativeDraft(
    Buffer.from(fallback, "base64"),
    "Synthetic",
  );
  expect(layout.nativeDraft?.fallbackRefs).toEqual([3, 4]);
  expect(layout.buttons[0]).toMatchObject({
    name: "",
    nativeOrigin: { frame: { width: 0 } },
  });
  expect(layout.buttons[1].nativeOrigin?.frame?.x).toBe(50000);
  expect(layout.canvasWidth).toBeLessThan(1000);
  expect(isCodeWindowFilePayload(createCodeWindowFilePayload(layout))).toBe(
    true,
  );
  expect(() =>
    makeNativeDraft(Buffer.from(negative, "base64"), "Synthetic"),
  ).toThrow("負の寸法");
});

it('keeps archive records advisory through disk, IPC and settings without changing legacy v4 support', async () => {
  const { resolveRecordingLayout } = await import('../domain/nativeRecordingEdges');
  const { layout } = makeNativeDraft(Buffer.from(readFileSync(resolve(
    'electron/src/sportscodeWindow/archive-profile.synthetic.b64'),'utf8'),'base64'),'X');
  const profile = layout.nativeDraft!.archiveProfile!;
  const claims = structuredClone(profile);
  claims.shapes.find(s=>s.role==='edge')!.classes=['ActivationLink'];
  for (const value of [undefined, profile, claims]) {
    layout.nativeDraft!.archiveProfile=value;
    const saved = wire(createCodeWindowFilePayload(layout));
    expect(isCodeWindowFilePayload(saved)).toBe(true);
    expect(saved.layout.nativeDraft.archiveProfile).toEqual(value);
    expect(isCodingPanelWindowCommand({type:'save-layout',layout:saved.layout,saveAs:true})).toBe(true);
    const view=resolveRecordingLayout(saved.layout);
    expect(view.recordingRoutes).toBeUndefined();
    expect(view.unavailable.size).toBe(12);
  }
  const forged=wire(createCodeWindowFilePayload(layout));
  forged.layout.nativeDraft.archiveProfile.execution='activate';
  expect(isCodeWindowFilePayload(forged)).toBe(false);
  expect(isCodingPanelWindowCommand({type:'save-layout',layout:forged.layout,saveAs:true})).toBe(false);
});

it('keeps raw and legacy omissions on reopen, including script-only windows with zero edges', async () => {
  const { resolveRecordingLayout } = await import('../domain/nativeRecordingEdges');
  const { reconcileNativeDraft } = await import('../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft');
  const { layout } = makeNativeDraft(Buffer.from(readFileSync(resolve(
    'electron/src/sportscodeWindow/push-pair.synthetic.b64'),'utf8'),'base64'),'X');
  expect(resolveRecordingLayout(layout).recordingRoutes?.size).toBe(3);
  expect(layout.nativeDraft!.links).toEqual([]);
  for (const key of ['omittedWindowFields','omittedButtonFields','omittedLinkFields','omittedScriptFields'] as const) {
    const raw = structuredClone(layout);
    const saved = createCodeWindowFilePayload(structuredClone(layout));
    delete saved.layout.nativeDraft!.archiveProfile;
    saved.layout.buttons[0].name='Work in progress';
    raw.nativeDraft![key]=['unread'];
    const before = JSON.stringify(saved);
    const reopened = reconcileNativeDraft(raw,saved);
    if(!isCodeWindowFilePayload(reopened)) throw Error('cannot reopen');
    expect(reopened.layout.buttons[0].name).toBe('Work in progress');
    expect(reopened.layout.nativeDraft![key]).toEqual(['unread']);
    expect(resolveRecordingLayout(reopened.layout).recordingRoutes).toBeUndefined();
    expect(JSON.stringify(saved)).toBe(before);
    saved.layout.nativeDraft![key]=['old-only','unread'];
    expect(reconcileNativeDraft(raw,saved)).toMatchObject({layout:{nativeDraft:{[key]:['unread','old-only']}}});
  }
});
