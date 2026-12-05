"""Build small, public synthetic frames from the repository's synthetic archive."""
import base64
import json
from pathlib import Path
import plistlib

FOLDER = Path("electron/src/sportscodeWindow")
FIXTURES = FOLDER.parent / "testing/sportscode-window-fixtures.json"
RAW = base64.b64decode(json.loads(FIXTURES.read_text())["raw"])


def fixture(variant):
    outer = plistlib.loads(RAW)
    objects = outer["$objects"]
    slot = objects[outer["$top"]["root"].data]["973rbp[ag"].data
    inner = plistlib.loads(objects[slot])
    members = inner["$objects"]
    first, second = members[3:5]

    def add(value):
        members.append(value)
        return plistlib.UID(len(members) - 1)

    def rect(x, y, width, height):
        return add({
            "NS.keys": [add(k) for k in ("Width", "X", "Height", "Y")],
            "NS.objects": [add(n) for n in (width, x, height, y)],
        })

    first["m_frame.cg"] = rect(-1.5, 68.0, 131.0, 32)
    first["m_secondaryName"] = add("Group")
    first["m_applyLabelBeforeDeactivations"] = True
    first["m_test_unmapped"] = True
    first["m_hasCustomLeadTime"] = True
    first["m_customLeadTime"] = 3.125
    first["m_hasLagTime"] = True
    first["m_lagTime"] = 0.0
    first["m_lagTimeIsReactive"] = False
    second["m_hasLagTime"] = False
    second["m_lagTime"] = 1.0
    second["m_applyLabelBeforeDeactivations"] = False
    if variant == "overlap":
        second["m_frame.cg"] = first["m_frame.cg"]
    if variant == "empty-oversize":
        first["m_primaryName"] = add("")
        first["m_frame.cg"] = rect(0, 9, 0, 2)
        second["m_frame.cg"] = rect(50000, 19, 20, 9)
    if variant == "negative-width":
        first["m_frame.cg"] = rect(0, 0, -7, 14)
    objects[slot] = plistlib.dumps(inner, fmt=plistlib.FMT_BINARY)
    return base64.b64encode(plistlib.dumps(outer, fmt=plistlib.FMT_BINARY)).decode()


(FOLDER / "authoring.synthetic.b64").write_text(fixture("standard") + "\n")
(FOLDER.parent / "testing/native-frame-cases.json").write_text(
    json.dumps({kind: fixture(kind) for kind in ("empty-oversize", "negative-width", "overlap")}, indent=2) + "\n"
)
