"""Build small, public synthetic frames from the repository's synthetic archive."""
import base64
import json
from pathlib import Path
import plistlib
import zlib

FOLDER = Path("electron/src/sportscodeWindow")
FIXTURES = FOLDER.parent / "testing/sportscode-window-fixtures.json"
RAW = base64.b64decode(json.loads(FIXTURES.read_text())["raw"])


def fixture(variant, expanded_keys=False, duplicate=False, unassigned=False, timed=False, reactive=False, scripted_fields=False, linked_key=False, ungrouped=False, resolved_titles=False, state_text=False, instance_counts=False, batch_names=False, filters=False, comparison=False, conditional=False, observed_report=False):
    versioned = variant.startswith("versioned-")
    if versioned:
        variant = variant[len("versioned-"):]
    empty = variant in ("empty-push", "empty-palette")
    if empty:
        variant = "push-switch" if variant == "empty-push" else "flagged-title"
    flags = variant in ("flagged-title", "mixed-flags")
    mixed = variant == "mixed-flags"
    if flags:
        variant = "writer-data"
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
    if not filters:
        first["m_test_unmapped"] = True
    first["m_hasCustomLeadTime"] = True
    first["m_customLeadTime"] = 3.125
    first["m_hasLagTime"] = True
    first["m_lagTime"] = 0.0
    first["m_lagTimeIsReactive"] = False
    second["m_hasLagTime"] = False
    second["m_lagTime"] = 1.0
    second["m_applyLabelBeforeDeactivations"] = False
    if variant in ("overlap", "appearance-overlap", "label-recording"):
        second["m_frame.cg"] = first["m_frame.cg"]
    if variant in ("appearance", "appearance-overlap", "appearance-keyed-font", "label-recording"):
        def dictionary(fields):
            return add({
                "NS.keys": [add(k) for k in fields],
                "NS.objects": [
                    v if isinstance(v, plistlib.UID) else add(v)
                    for v in fields.values()
                ],
            })

        def rgba(r, g, b, a):
            return dictionary({"r": r, "g": g, "b": b, "a": a})

        inner["$top"]["m_backgroundColor"] = rgba(.1, .2, .3, 1)
        first.update({
            "m_backgroundColor.cw": rgba(.2, .3, .4, .5),
            "m_backgroundCGImage": dictionary({
                "width": 2,
                "height": 2,
                "data": add({"NS.data": zlib.compress(bytes([
                    240, 32, 5, 255, 0, 64, 100, 128,
                    0, 0, 0, 0, 7, 69, 210, 255,
                ]))}),
            }),
            "m_borderCGColor": rgba(1, 0, 0, 1),
            "m_borderWidth": 0.0,
            "m_buttonOpacity": .8,
            "m_showTitle": False,
            "m_showIdentifiers": True,
            "m_wrapText": True,
            "m_nameStringAttributes.cw": dictionary({
                "__CWFont": add({
                    "NSFontSizeAttribute": 17.5,
                    "NSFontNameAttribute": add("Helvetica"),
                }),
                "__CWForegroundColor": rgba(1, 1, 1, 1),
                "NSUnderline": 1,
            }),
        })
        if variant in ("appearance-overlap", "label-recording"):
            second["m_wrapText"] = False
            second["m_nameStringAttributes.cw"] = dictionary({
                "__CWFont": add({"NSFontSizeAttribute": 42.0}),
            })
            attributes = members[first["m_nameStringAttributes.cw"].data]["NS.objects"]
            attributes[0] = dictionary({
                "NSFontNameAttribute": "Helvetica",
                "NSFontSizeAttribute": 17.5,
            })
        if variant == "appearance-keyed-font":
            attributes = members[first["m_nameStringAttributes.cw"].data]["NS.objects"]
            attributes[0] = dictionary({
                "NSFontNameAttribute": "HelveticaNeue-Bold",
                "NSFontSizeAttribute": 24.0,
            })
            duplicate = add({
                "NS.keys": [add("NSFontNameAttribute"), add("NSFontNameAttribute")],
                "NS.objects": [add("Helvetica"), add("MarkerFelt-Thin")],
            })
            second["m_nameStringAttributes.cw"] = dictionary({"__CWFont": duplicate})
            second["m_frame.cg"] = rect(140, 68, 30, 24)
        # The palette scenario requires all paint fields to be readable.
        if not state_text and not instance_counts:
            # Out-of-range optional paint is ignored without losing the button.
            second["m_backgroundColor.cw"] = rgba(4, .1, .2, 1)
            second["m_backgroundCGImage"] = dictionary({
                "width": 0, "height": 2, "data": add({"NS.data": b""}),
            })
    if variant == "label-recording":
        code = members[second["m_scriptData"].data]
        code["script_code"] = add('$s = BUTTON NAME "anchor"\nRENAME $s + " Scrum"\nSHOW $s')
        label = dict(first)
        # Synthetic local coding scenario; no vendor bytes are redistributed.
        label["m_codeButtonType"] = 1
        label["m_primaryName"] = add("Feed")
        label["m_secondaryName"] = add("Original Group")
        label["m_showTitle"] = True
        label["m_frame.cg"] = rect(140, 68, 144, 32)
        label.pop("m_identifier")
        label["m_scriptData"] = add({**code, "script_code": add(
            '$s = BUTTON NAME "anchor"\nRENAME $s + " Feed"\nRENAME GROUP "Set Piece"'
        )})
        buttons = members[inner["$top"]["m_codeButtons"].data]
        away = dict(first)
        away["m_identifier"] = add("visitor")
        away["m_primaryName"] = add("Away input")
        away["m_frame.cg"] = rect(292, 68, 100, 32)
        away_code = dict(second)
        away_code["m_primaryName"] = add("Away lineout")
        away_code["m_frame.cg"] = rect(396, 68, 100, 32)
        away_code["m_scriptData"] = add({**code, "script_code": add(
            '$s = BUTTON NAME "visitor"\nRENAME $s + " Lineout"'
        )})
        away_label = dict(label)
        away_label["m_primaryName"] = add("Throw")
        away_label["m_frame.cg"] = rect(500, 68, 100, 32)
        away_label["m_scriptData"] = add({**code, "script_code": add(
            '$s = BUTTON NAME "visitor"\nRENAME $s + " Throw"\nRENAME GROUP "Set Piece"'
        )})
        def assigned_key(key, flags, base="c", position=8):
            return add({"m_keyEvent": add({
                "NSKeys": add(key), "NSUnmodKeys": add(base),
                "NSKeyCode": position, "NSModifierFlags": flags,
            })})

        away_code.update(m_codeButtonType=0, m_hotkey=assigned_key("c", 0), m_showHotkey=False)
        away_label.update(m_hotkey=assigned_key("C", 1 << 17), m_showHotkey=True)
        def text_source(identifier, title, expr, x, y):
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add(title),
                "m_secondaryName": add("Setup"), "m_showTitle": True,
                "m_identifier": add(identifier),
                "m_frame.cg": rect(x, y, 140, 28),
                **({"m_scriptData": add({**code, "script_code": add(expr)})} if expr else {}),
            }))

        if batch_names:
            # Two fixed ID anchors and a linked negative control. Both
            # derived buttons inherit the visitor name, one also the group.
            away.update(m_hasCustomLeadTime=False, m_hasLagTime=False, m_showTitle=True)
            label.pop("m_scriptData")
            label.update(m_primaryName=add("Set Piece"), m_identifier=add("phase"))
            text_source("sideText", "Side output", '$side = #"visitor"\nSHOW $side', 10, 110)
            text_source("groupText", "Group output", 'SHOW BUTTON NAME "phase"', 160, 110)
            away_code["m_scriptData"] = add({**code, "script_code": add(
                '$s = BUTTON "sideText"\nRENAME $s + " Lineout"'
            )})
            away_label["m_scriptData"] = add({**code, "script_code": add(
                '$s = @"sideText"\nRENAME $s + " Throw"\nRENAME GROUP BUTTON "groupText"'
            )})
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 0, "m_primaryName": add("Mark"),
                "m_identifier": add("event1"), "m_showTitle": True,
                "m_frame.cg": rect(310, 110, 140, 28),
                "m_scriptData": add({**code, "script_code": add(
                    '$side = @"sideText"\n'
                    'IF (BUTTON #"event1" STATE=1, ADD LABEL "Side":$side WITH ID "side1")'
                )}),
            }))
            if batch_names == 'conditional':
                text_source("guarded", "Selection",
                            'IF (BUTTON #"trialKey" STATE = 1, RENAME "Selected", RENAME "Waiting")',
                            470, 110)
            # Fixed names without script identifiers. Exercise working-copy edits.
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 0, "m_primaryName": add("Drill"), "m_showTitle": True,
                "m_frame.cg": rect(10, 150, 140, 28), "m_hotkey": assigned_key("u", 0, "u", 32),
                "m_hasCustomLeadTime": True, "m_customLeadTime": 0.0,
                "m_hasLagTime": False, "m_lagTimeIsReactive": False,
            }))
            if batch_names == 'conditional':
                members[buttons["NS.objects"][-1].data]["m_identifier"] = add("trialKey")
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add("Inside"), "m_showTitle": True,
                "m_secondaryName": add("Trial"), "m_frame.cg": rect(160, 150, 140, 28),
                "m_hotkey": assigned_key("U", 1 << 17, "u", 32),
            }))
        if scripted_fields:
            away_code["m_primaryName"] = add("")
            away_label["m_secondaryName"] = add("")
        if timed:
            away_code.update(m_hasCustomLeadTime=True, m_customLeadTime=1.25,
                             m_hasLagTime=True, m_lagTime=1.5, m_lagTimeIsReactive=reactive)
        if linked_key:
            # A normal two-press code apart from its unclassified edge.
            first.update(m_hasCustomLeadTime=False, m_hasLagTime=False,
                         m_hotkey=assigned_key("j", 0, "j", 38), m_showHotkey=True)
            second["m_frame.cg"] = rect(0, 115, 130, 32)
        if resolved_titles:
            # The anchor changes only its group. Its value is stable even when
            # the owner has a different local team or no team configured.
            away.update(m_codeButtonType=1, m_primaryName=add("${Team1}"),
                        m_secondaryName=add("Old"), m_showTitle=False,
                        m_hotkey=assigned_key("b", 0, "b", 11), m_showHotkey=True,
                        m_scriptData=add({**code, "script_code": add(
                            '$group = "${Team2} Source"\nRENAME GROUP $group'
                        )}))
            away_code.update(m_primaryName=add(""), m_showTitle=True,
                             m_identifier=add("interval"))
            away_label["m_scriptData"] = add({**code, "script_code": add(
                '$s = BUTTON NAME "visitor"\nRENAME $s + " Throw"\nRENAME GROUP "Team2 Phase"'
            )})
            # Negative control for Hudl's Change Dynamic Button Name workflow.
            # Use a known label and a real target ID, not a guessed Toggle kind.
            conditional = dict(away_label)
            conditional.update(m_primaryName=add(""), m_secondaryName=add("Conditional"),
                               m_hotkey=assigned_key("d", 0, "d", 2),
                               m_scriptData=add({**code, "script_code": add(
                                   '$value = BUTTON NAME "visitor"\n'
                                   'IF (BUTTON #"interval" STATE = 1, RENAME $value)'
                               )}))
            conditional["m_frame.cg"] = rect(140, 115, 140, 32)
            buttons["NS.objects"].append(add(conditional))
        if state_text:
            # The state anchors are Codes with stable names and no links.
            away.pop("m_scriptData", None)
            away.update(m_codeButtonType=0, m_hasCustomLeadTime=False,
                        m_hasLagTime=False, m_lagTimeIsReactive=False)
            # SHOW COUNT is output only. The live STATE still drives the
            # paired Code, label group, title, opacity and palette below.
            away_code["m_scriptData"] = add({**code, "script_code": add(
                "SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)"
            )})
            away_code.update(m_identifier=add("interval"), m_showTitle=True,
                             m_primaryName=add("Away input Lineout"))
            away_label.update(m_primaryName=add(""), m_secondaryName=add("Set Piece"),
                              m_scriptData=add({**code, "script_code": add(
                                  "IF (button #'visitor' state = 1 or button #\"interval\" state = 1, "
                                  "button opacity 100, button opacity 15)\n"
                                  "IF (button #'visitor' state = 1 or button #\"interval\" state = 1, "
                                  "BUTTON COLOR (100,0,0), BUTTON COLOR (0,0,100))\n"
                                  '$a = ""\n'
                                  "If (button #'visitor' state = 1 or button #\"interval\" state = 1, $a = \"SHOT\")\n"
                                  'RENAME $a\nSHOW $a'
                              )}))
            for x, key, position, value, group, command in (
                (140, "d", 2, "Loose head", "Old", 'RENAME GROUP "FROM"'),
                (300, "v", 9, "", "", 'RENAME "Loose"'),
            ):
                dependent = dict(away_label)
                dependent.update(m_primaryName=add(value), m_secondaryName=add(group),
                                 m_hotkey=assigned_key(key, 0, key, position),
                                 m_scriptData=add({**code, "script_code": add(
                                     'if (button #"interval" state = 1, ' + command + ')'
                                 )}), **{"m_frame.cg": rect(x, 115, 140, 32)})
                buttons["NS.objects"].append(add(dependent))
            # Same title, different IDs and opaque fills. Only known label
            # roles here, never a guessed numeric type for inactive buttons.
            for left, identifier, fill in (
                (320, "color11", rgba(0, .8, .4, 1)),
                (460, "color12", rgba(.4, .2, 0, 1)),
            ):
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 1,
                    "m_identifier": add(identifier),
                    "m_primaryName": add("Same color title"),
                    "m_secondaryName": add("Synthetic"),
                    "m_backgroundColor.cw": fill,
                    "m_buttonOpacity": 1,
                    "m_frame.cg": rect(left, 156, 130, 32),
                }))
            # A paired conditional name and palette uses the same Code ID.
            # Leave the saved value empty; no active branch means no label.
            pair = {
                "m_codeButtonType": 1, "m_primaryName": add(""),
                "m_secondaryName": add("Result"), "m_showTitle": True,
                "m_frame.cg": rect(0, 196, 290, 32),
                "m_hotkey": assigned_key("h", 0, "h", 4),
                "m_backgroundColor.cw": rgba(.2, .2, .2, 1),
                "m_scriptData": add({**code, "script_code": add(
                    '$a = "From " + #"interval" + "!"\n'
                    '$b = "From " + #"visitor" + "!"\n'
                    'IF (button #"interval" state = 1, RENAME $a)\n'
                    'IF (button #"interval" state = 1, BUTTON COLOR #"color11")\n'
                    'IF (button #"visitor" state = 1, RENAME $b)\n'
                    "IF (button #'visitor' state = 1, BUTTON COLOR #'color12')"
                )}),
            }
            buttons["NS.objects"].append(add(pair))
            # Distinct destinations prove both dispatch paths in every mode.
            pointer = {k: v for k, v in pair.items() if k != "m_hotkey"}
            pointer["m_identifier"] = add("pairedPointer")
            pointer["m_secondaryName"] = add("Pointer")
            pointer["m_frame.cg"] = rect(300, 196, 290, 32)
            buttons["NS.objects"].append(add(pointer))
            # Two destinations distinguish stored-key and pointer delivery.
            # The archived group must never leak into the resulting label.
            for key, position, x, group in (("u", 32, 0, "Area"), ("y", 16, 300, "Side")):
                grouped = dict(pair)
                grouped.update(m_secondaryName=add("Archived"),
                               m_hotkey=assigned_key(key, 0, key, position),
                               m_scriptData=add({**code, "script_code": add(
                                   '$a = "Via " + #"interval"\n'
                                   '$b = #"visitor" + " via"\n'
                                   f'IF (button #"interval" state = 1 AND button #"visitor" state = 0, RENAME GROUP "{group}")\n'
                                   'IF (button #"interval" state = 1 AND button #"visitor" state = 0, RENAME $a)\n'
                                   'IF (button #"interval" state = 1 AND button #"visitor" state = 0, BUTTON COLOR (100,40,0))\n'
                                   f'IF (button #"interval" state = 0 AND button #"visitor" state = 1, RENAME GROUP "{group} 2")\n'
                                   'IF (button #"interval" state = 0 AND button #"visitor" state = 1, RENAME $b)\n'
                                   'IF (button #"interval" state = 0 AND button #"visitor" state = 1, BUTTON COLOR (0,20,100))'
                               )}), **{"m_frame.cg": rect(x, 236, 290, 32)})
                buttons["NS.objects"].append(add(grouped))
            # Independent manual Code. A second press closes the row opened
            # under the first condition, even if its source is no longer on.
            away.update(m_hotkey=assigned_key("w", 0, "w", 13), m_showTitle=True)
            manual = dict(away)
            manual.update(m_primaryName=add(""), m_identifier=add("manual"),
                          m_showHotkey=True, m_hotkey=assigned_key("m", 0, "m", 46),
                          m_scriptData=add({**code, "script_code": add(
                              '$a = "Phase " + #"interval" + "."\n'
                              '$b = "Phase " + #"color11" + "."\n'
                              'IF (button #"interval" state = 1, RENAME $a)\n'
                              'IF (button #"interval" state = 1, BUTTON COLOR #"color11")\n'
                              'IF (button #"visitor" state = 1, RENAME $b)\n'
                              'IF (button #"visitor" state = 1, BUTTON COLOR #"color12")'
                          )}), **{"m_frame.cg": rect(0, 276, 290, 32)})
            manual["m_backgroundColor.cw"] = rgba(.2, .2, .2, 1)
            buttons["NS.objects"].append(add(manual))
            # One independent manual trigger, two separately timed Code rows.
            pilot = dict(manual)
            pilot.pop("m_scriptData")
            pilot.update(m_primaryName=add("Pitch"), m_identifier=add("pilot"),
                         m_hotkey=assigned_key("i", 0, "i", 34),
                         m_hasCustomLeadTime=True, m_customLeadTime=.375,
                         **{"m_frame.cg": rect(0, 316, 148, 32)})
            buttons["NS.objects"].append(add(pilot))
            for key, pos, x, title, color, lead, extend in (
                ("o", 31, 160, "Fixed", "color11", .625, False),
                ("p", 35, 380, "Extend", "color12", 0., True),
            ):
                timed = dict(manual)
                timed.update(m_identifier=add(title.lower()),
                             m_hotkey=assigned_key(key, 0, key, pos),
                             m_hasCustomLeadTime=True, m_customLeadTime=lead,
                             m_hasLagTime=True, m_lagTime=3., m_lagTimeIsReactive=extend,
                             m_scriptData=add({**code, "script_code": add(
                                 f'$a = "{title} " + #"pilot" + "."\n'
                                 'IF (button #"pilot" state = 1, RENAME $a)\n'
                                 f'IF (button #"pilot" state = 1, BUTTON COLOR #"{color}")'
                             )}), **{"m_frame.cg": rect(x, 316, 210, 32)})
                buttons["NS.objects"].append(add(timed))
            counter = dict(pilot)
            counter.pop("m_hotkey")
            counter.update(m_identifier=add("rowCount"), m_primaryName=add("Intervals"),
                           m_hasCustomLeadTime=False, m_showHotkey=False,
                           m_scriptData=add({**code, "script_code": add(
                               'SHOW COUNT INSTANCES WHERE ROW = "Away input Lineout"'
                           )}), **{"m_frame.cg": rect(0, 356, 185, 36)})
            buttons["NS.objects"].append(add(counter))
            subset = dict(counter)
            subset.update(m_identifier=add("tagCount"), m_primaryName=add("Tagged"),
                          m_scriptData=add({**code, "script_code": add(
                              '$m = COUNT "SHOT" AND "Loose" WHERE ROW = #"interval"\nSHOW $m'
                          )}), **{"m_frame.cg": rect(210, 356, 185, 36)})
            buttons["NS.objects"].append(add(subset))
            reviewed = dict(counter)
            reviewed.update(m_identifier=add("groupCount"), m_primaryName=add("Staged"),
                            m_scriptData=add({**code, "script_code": add(
                                'SHOW COUNT "SHOT" WHERE GROUP = "Stage" AND ROW = "Away input Lineout"'
                            )}), **{"m_frame.cg": rect(410, 356, 185, 36)})
            buttons["NS.objects"].append(add(reviewed))
            # A real archived shortcut with disjoint text and identifier lookup.
            # Both state reads use the same recording snapshot on each press.
            named = dict(away_label)
            named.update(m_primaryName=add(""), m_secondaryName=add(""),
                         m_hotkey=assigned_key("Z", 1 << 17, "z", 6),
                         m_showHotkey=True,
                         m_scriptData=add({**code, "script_code": add(
                             '$line = BUTTON #"interval" STATE\n'
                             '$other = BUTTON "Away input" STATE\n'
                             'IF ($other = 1 AND $line = 0, BUTTON OPACITY 100, BUTTON OPACITY 65)\n'
                             'IF ($line = 1 AND $other = 0, BUTTON COLOR #"color11", BUTTON COLOR #"color12")\n'
                             'IF ($line = 1 AND BUTTON "Away input" STATE = 0, RENAME "Jump")\n'
                             'IF ($line = 1 AND $other = 0, RENAME GROUP "Stage")\n'
                             'IF ($other = 1 AND $line = 0, RENAME "Carry")\n'
                             'IF ($other = 1 AND $line = 0, RENAME GROUP "Entry")'
                         )}), **{"m_frame.cg": rect(305, 276, 155, 32)})
            buttons["NS.objects"].append(add(named))
            ambiguous = dict(away_label)
            ambiguous.update(m_primaryName=add("Never"), m_secondaryName=add("Invalid"),
                             m_hotkey=assigned_key("q", 0, "q", 12),
                             m_scriptData=add({**code, "script_code": add(
                                 'IF (BUTTON "Same color title" STATE = 0, RENAME "Off")'
                             )}), **{"m_frame.cg": rect(468, 276, 128, 32)})
            buttons["NS.objects"].append(add(ambiguous))
            # Only interval active: true value and false group branch.
            phase = dict(away_label)
            phase.update(m_secondaryName=add("Archived"), m_hotkey=assigned_key("b", 0, "b", 11),
                         m_scriptData=add({**code, "script_code": add(
                             "IF (BUTTON #\"interval\" STATE = 1, BUTTON COLOR #'color11', BUTTON COLOR #\"color12\")\n"
                             'IF (BUTTON #"interval" STATE = 1 AND BUTTON #"visitor" STATE = 0, '
                             'RENAME "One, active", RENAME "Other, state")\n'
                             'IF (BUTTON #"interval" STATE = 0, RENAME GROUP "Closed", RENAME GROUP "Phase")'
                         )}), **{"m_frame.cg": rect(460, 115, 140, 32)})
            buttons["NS.objects"].append(add(phase))
            # An unresolved link endpoint is neither on nor off.
            blocked = dict(away_label)
            blocked.update(m_secondaryName=add("Invalid"), m_hotkey=assigned_key("n", 0, "n", 45),
                           m_scriptData=add({**code, "script_code": add(
                               'IF (BUTTON #"anchor" STATE = 0, RENAME "Not off", RENAME "Not on")'
                           )}), **{"m_frame.cg": rect(0, 156, 140, 32)})
            buttons["NS.objects"].append(add(blocked))
            opacity = dict(away_label)
            opacity.update(m_primaryName=add("Pass"), m_secondaryName=add("Play"),
                           m_hotkey=assigned_key("g", 0, "g", 5),
                           m_scriptData=add({**code, "script_code": add(
                               "IF (button #'interval' state = 1, button opacity 100, button opacity 40)"
                           )}), **{"m_frame.cg": rect(160, 156, 140, 32)})
            buttons["NS.objects"].append(add(opacity))
            # Same document, deliberately distinct source titles, outputs and IDs.
            text_source("zone1", "North", None, 0, 488)
            text_source("phrase2", "Phase title", 'SHOW "Open"', 149, 488)
            text_source("note3", "Note title", 'SHOW "Review"', 298, 488)
            text_source("check4", "Check title", 'SHOW "Seen"', 447, 488)
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 0, "m_primaryName": add("Marker"),
                "m_identifier": add("marker7"), "m_showTitle": True,
                "m_hotkey": assigned_key("U", 1 << 17, "u", 32), "m_showHotkey": True,
                "m_hasCustomLeadTime": True, "m_customLeadTime": 0.0,
                "m_hasLagTime": False, "m_lagTimeIsReactive": False,
                "m_scriptData": add({**code, "script_code": add(
                    '$entry = BUTTON NAME "zone1"\n'
                    '$phaseName = BUTTON "phrase2"\n'
                    '$flag = @"note3"\n'
                    '$mark = BUTTON #"marker7" STATE\n'
                    '$playing = BUTTON #"pilot" STATE\n'
                    'IF ($mark = 1, ADD LABEL "Zone":$entry WITH ID "Z9")\n'
                    'IF ($playing=1 AND $mark=1, ADD LABEL "Phase":$phaseName WITH ID "A1")\n'
                    'IF ($mark=1 AND BUTTON #"pilot" STATE=1, ADD LABEL $flag WITH ID "C1")\n'
                    'IF ($mark=1, BUTTON COLOR #"color11")\n'
                    'IF ($mark=1, SHOW $entry)'
                )}),
                "m_frame.cg": rect(190, 454, 205, 26),
            }))
            # Manual follow-up: only valid while the scripted Code is open.
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add(""),
                "m_secondaryName": add(""), "m_showTitle": True,
                "m_hotkey": assigned_key("D", 1 << 17, "d", 2), "m_showHotkey": True,
                "m_scriptData": add({**code, "script_code": add(
                    'IF (BUTTON #"marker7" STATE=1, BUTTON OPACITY 100, BUTTON OPACITY 45)\n'
                    'IF (BUTTON #"marker7" STATE=1, RENAME @"check4")\n'
                    'IF (BUTTON #"marker7" STATE=1, RENAME GROUP "Check")'
                )}),
                "m_frame.cg": rect(410, 454, 170, 26),
            }))
            # A conditional SHOW value is data, independent of the stored name.
            # Its consumer appears first so resolving in archive order cannot work.
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add("Never use saved"),
                "m_secondaryName": add("Unused"), "m_showTitle": True,
                "m_identifier": add("confirm7"), "m_showHotkey": True,
                "m_hotkey": assigned_key("K", 1 << 17, "k", 40),
                "m_frame.cg": rect(300, 525, 288, 28),
                "m_scriptData": add({**code, "script_code": add(
                    'RENAME "Review " + @"flow7"\n'
                    'RENAME GROUP BUTTON "flow7" + " phase"'
                )}),
            }))
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add(""),
                "m_secondaryName": add("Stage"), "m_showTitle": True,
                "m_identifier": add("flow7"),
                "m_frame.cg": rect(0, 525, 285, 28),
                "m_scriptData": add({**code, "script_code": add(
                    '$owner = BUTTON #"marker7" STATE\n'
                    '$peer = BUTTON #"pilot" STATE\n'
                    'IF ($owner=1, BUTTON OPACITY 100, BUTTON OPACITY 15)\n'
                    '$title = ""\n'
                    'IF ($owner=1 AND $peer=0, $title="Solo")\n'
                    'IF ($peer=1 AND $owner=1, $title="Pair")\n'
                    'RENAME $title\nSHOW $title'
                )}),
            }))
            # Two independent native self highlights. One restores the
            # authored fill. The other explicitly sets the idle palette.
            for control in (away, pilot):
                control.pop("m_backgroundCGImage", None)
                control["m_backgroundColor.cw"] = rgba(.2, .2, .2, 1)
                control["m_buttonOpacity"] = 1
            away["m_scriptData"] = add({**code, "script_code": add(
                "$var = ($this_button)\nif (button $var state = 1, button color #'color11')"
            )})
            pilot["m_scriptData"] = add({**code, "script_code": add(
                "button color #'color12'\n"
                '$phase = ($THIS_BUTTON)\nIF (BUTTON $phase STATE = 1, BUTTON COLOR #"color11")'
            )})
        if ungrouped:
            for x, key, position, value in (
                (140, "d", 2, "Away input Throw"),
                (300, "v", 9, "Loose"),
                (460, " ", 49, "Space conflict"),
            ):
                loose = dict(away_label)
                loose.pop("m_scriptData")
                loose.update(m_primaryName=add(value), m_secondaryName=add(""),
                             m_hotkey=assigned_key(key, 0, key, position),
                             **{"m_frame.cg": rect(x, 115, 140, 32)})
                buttons["NS.objects"].append(add(loose))
        if expanded_keys:
            away_code["m_hotkey"] = assigned_key("\uf70b", (1 << 23) | (1 << 18) | (1 << 17), "\uf70b", 100)  # F8
            away_label["m_hotkey"] = away_code["m_hotkey"] if duplicate else assigned_key(">", 1 << 17, ".", 47)
        if unassigned:
            # A malformed key on a different button must not prevent manual clicks.
            away["m_hotkey"] = add({})
            del away_code["m_hotkey"]
            del away_label["m_hotkey"]
        buttons["NS.objects"].extend(add(item) for item in (label, away, away_code, away_label))
        if instance_counts:
            for index, (key, position, name, script) in enumerate((
                ("c", 8, "Checks", "SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)"),
                ("k", 40, "Total", "$n = count instances\nSHOW $n"),
                ("u", 32, "Previous", '$r = COUNT INSTANCES WHERE ROW = "Scrum"\nshow $r'),
                ("g", 5, "Blocked", 'SHOW COUNT INSTANCES\nSHOW INSTANCES'),
            )):
                target = away_code if not index else dict(away_code)
                target.update(m_primaryName=add(name), m_identifier=add("counter" + str(index)),
                              m_hotkey=assigned_key(key, 0, key, position),
                              m_showHotkey=True, m_showTitle=True, m_hasCustomLeadTime=False,
                              m_scriptData=add({**code, "script_code": add(script)}),
                              **{"m_frame.cg": rect(210 * (index % 2), 116 + 52 * (index // 2), 195, 42)})
                if index:
                    buttons["NS.objects"].append(add(target))
            # This label has a guard on the active Code, never its display count.
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add("Direct"),
                "m_secondaryName": add("Unused"), "m_identifier": add("fromCounter"),
                "m_hotkey": assigned_key("d", 0, "d", 2), "m_showTitle": True,
                "m_scriptData": add({**code, "script_code": add(
                    'IF (BUTTON #"counter0" STATE = 1, RENAME GROUP "Source")'
                )}), "m_frame.cg": rect(420, 116, 170, 42),
            }))
            # Separate stable labels and rows. The report source has a deliberately
            # unknown role. A paired query must never arm that role or its key.
            for x, kind, identifier, name in (
                (0, 0, "row_ref", "Scrum"), (210, 1, "tag_ref", "Pass"),
            ):
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": kind, "m_primaryName": add(name),
                    "m_secondaryName": add(""), "m_identifier": add(identifier),
                    "m_frame.cg": rect(x, 220, 190, 36),
                }))
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 0, "m_primaryName": add("Carry"),
                "m_identifier": add("carry_ref"), "m_frame.cg": rect(420, 220, 150, 36),
            }))
            buttons["NS.objects"].append(add({
                "m_codeButtonType": 1, "m_primaryName": add("Reviewed"), "m_showTitle": True,
                "m_secondaryName": add("Review state"), "m_identifier": add("review_mark"),
                "m_hotkey": assigned_key("j", 0, "j", 38), "m_showHotkey": True,
                "m_frame.cg": rect(420, 266, 160, 36),
            }))
            # A separate label owns the group. The counted value stays in Play.
            for idx, (title, expression) in enumerate((
                ("Seen passes", '"Pass" WHERE GROUP = "Review state" AND ROW = "Scrum"'),
                ("Pending passes", '"Pass" WHERE GROUP != "Review state" AND ROW = "Scrum"'),
                ("By phase", 'INSTANCES WHERE GROUP = "Play" AND ROW = "Scrum"'),
            )):
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 0, "m_primaryName": add(title),
                    "m_identifier": add("grouped" + str(idx)), "m_showTitle": True,
                    "m_hasCustomLeadTime": False, "m_hasLagTime": False,
                    "m_scriptData": add({**code, "script_code": add("SHOW COUNT " + expression)}),
                    "m_frame.cg": rect(idx*195, 620, 175, 36),
                }))
            if filters:
                for idx, (title, expression) in enumerate((
                    ("Outcome labels", 'LABEL "Won" WHERE ROW = "Scrum"'),
                    ("Exact review", '"Review state"."Reviewed"'),
                    ("Third scrum", 'LABELS IN INSTANCES WHERE ROW = "Scrum" LIMIT 2, 1'),
                )):
                    buttons["NS.objects"].append(add({
                        "m_codeButtonType": 0, "m_primaryName": add(title),
                        "m_identifier": add("occurrence" + str(idx)), "m_showTitle": True,
                        "m_hasCustomLeadTime": False, "m_hasLagTime": False,
                        "m_scriptData": add({**code, "script_code": add("SHOW COUNT " + expression)}),
                        "m_frame.cg": rect(idx*195, 708, 175, 36),
                    }))
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 0, "m_primaryName": add("Against passes"),
                    "m_identifier": add("comparison"), "m_showTitle": True,
                    "m_hasCustomLeadTime": False, "m_hasLagTime": False,
                    "m_scriptData": add({**code, "script_code": add(
                        '$p = COUNT "Pass" WHERE ROW = "Scrum"\n$w = COUNT "Won" WHERE ROW = "Scrum"\n'
                        'SHOW $w\nIF($w > $p, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))'
                    )}),
                    "m_frame.cg": rect(0, 754, 175, 36),
                }))
            # Read-only arithmetic. The arbitrary unsupported type has no
            # execution privileges, including when the archive stores a key.
            for idx, (title, script) in enumerate((
                ("Share", "$red = LENGTH INSTANCES WHERE ROW = #'row_ref'\n"
                 "$blue = LENGTH INSTANCES WHERE ROW = #'carry_ref'\n"
                 "$total = $red + $blue\n$part = $red / $total\n"
                 "$value = ROUND ($part * 100, 0)\nSHOW $value"),
                ("Elapsed", '$s = LENGTH INSTANCES WHERE ROW = "Scrum"\nSHOW TIMER ($s,0)'),
                ("Mean", '$duration = LENGTH INSTANCES WHERE ROW = "Checks"\n'
                 '$n = COUNT INSTANCES WHERE ROW = "Checks"\n'
                 '$mean = ROUND (($duration / $n), 1)\nSHOW TIMER2 ($mean,0)'),
                ("Seconds", '$s = LENGTH INSTANCES WHERE ROW = "Scrum"\n'
                 'SHOW ROUND ($s,2)\nSHOW INSTANCES WHERE ROW = "Scrum"'),
                ("Cross row", '$a = COUNT "Pass" WHERE ROW = "Scrum"\n'
                 '$b = COUNT "Pass" WHERE ROW = "Carry"\n$t = $a + $b\nSHOW $t'),
                ("Earliest", "$clips = INSTANCES LIMIT 2\nSHOW COUNT $clips"),
                ("NextPair", "$clips = INSTANCES LIMIT 4, 2\nSHOW COUNT $clips\nSHOW $clips"),
                ("LastRow", "$clips = INSTANCES WHERE ROW = #'row_ref' LIMIT -1,-1\nSHOW $clips"),
                ("Reviewed", '$clips = "Reviewed" WHERE ROW = "Scrum" LIMIT 4\nSHOW COUNT $clips\nSHOW $clips'),
                ("FromEnd", "$s = LENGTH INSTANCE[-3]\nSHOW $s"),
                ("SecondClip", "$s = LENGTH INSTANCE[2]\nSHOW $s"),
                ("Row duration", '$items = INSTANCES WHERE ROW = "Scrum"\nSHOW LENGTH $items'),
                ("Reviewed duration", '$s = LENGTH "Reviewed" WHERE ROW = "Scrum"\nSHOW $s'),
                ("Pass graph", '$one = "Pass" WHERE ROW = "Scrum"\n'
                 'CHART (COUNT $one, "From set", COLOR (100,0,0), $one)\n'
                 '$two = "Pass" WHERE ROW = "Carry"\n'
                 'CHART (COUNT $two, "From phase", COLOR (0,40,80), $two)'),
                ("Segment share", '$a = LENGTH INSTANCES AND "Other" WHERE ROW = "Scrum"\n'
                 '$b = LENGTH INSTANCES AND "Other" WHERE ROW = "Carry"\n'
                 '$den = $a + $b\n$pa = $a / $den *100\n$ra = ROUND ($pa,0)\n'
                 '$pb = $b / $den *100\n$rb = ROUND ($pb,0)\n'
                 'CHART ($ra, "Set", COLOR #"above")\nCHART ($rb, "Phase", COLOR #"below")'),
                ("Mismatched", '$s = LENGTH INSTANCES WHERE ROW = "Scrum"\n'
                 'SHOW ROUND ($s,2)\nSHOW INSTANCES WHERE ROW = "Carry"'),
                ("Pass caption", '$a = COUNT "Pass" WHERE ROW = "Scrum"\n'
                 '$b = COUNT "Pass" WHERE ROW = "Carry"\nSHOW STRING ($a + $b) + " passes"'),
            )):
                if observed_report and title == "Pass caption":
                    continue
                metric = {"m_codeButtonType": 777, "m_primaryName": add(title),
                          "m_identifier": add("metric" + str(idx)), "m_showTitle": True,
                          "m_scriptData": add({**code, "script_code": add(script)}),
                          "m_frame.cg": rect((idx % 3)*195, 314+(idx//3)*45, 175, 36)}
                if idx == 0:
                    metric.update(m_hotkey=assigned_key("n", 0, "n", 45), m_showHotkey=True)
                buttons["NS.objects"].append(add(metric))
            for x, kind, key, pos, title, script in (
                (0, 0, "y", 16, "Filtered",
                 '$m = COUNT #"tag_ref" AND "Other" WHERE ROW = #"row_ref" AND END TIME > 5 AND END TIME < 10\nSHOW $m'),
                (210, 777, "b", 11, "Review",
                 '$a = #"row_ref"\n$chance = #"tag_ref" WHERE ROW = $a AND START TIME >= 4 AND START TIME <= 7\nSHOW COUNT $chance\nSHOW $chance'),
            ):
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": kind, "m_primaryName": add(title),
                    "m_identifier": add(title.lower()), "m_showTitle": True,
                    "m_hotkey": assigned_key(key, 0, key, pos), "m_showHotkey": True,
                    "m_scriptData": add({**code, "script_code": add(script)}),
                    "m_frame.cg": rect(x, 266, 190, 36),
                }))
        if state_text or instance_counts:
            # Real parser and persisted ID lookups. The arbitrary kinds
            # below must never acquire recording roles or runnable keys.
            top = 410 if state_text else 555
            base = "Fixed Pitch." if state_text else "Scrum"
            hit = "Phase Same color title." if state_text else "Checks"
            for x, ref, name in [(0, 'baseRow', base), (204, 'hitRow', hit)]:
                if not state_text and ref == 'hitRow':
                    continue  # Reuse the clicked counter, ID counter0.
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 0, "m_primaryName": add(name),
                    "m_identifier": add(ref), "m_showTitle": True,
                    "m_hasCustomLeadTime": False, "m_hasLagTime": False,
                    "m_scriptData": add({**code, "script_code": add(
                        'SHOW COUNT INSTANCES WHERE ROW = ($this_button)'
                    )}),
                    "m_frame.cg": rect(x, top, 195, 40),
                }))
            for idx, (ref, fill) in enumerate((
                ('initial', rgba(0, 0, 0, 0)), ('above', rgba(0, .6, 0, 1)),
                ('middle', rgba(1, .8, 0, 1)), ('below', rgba(.8, 0, 0, 1)),
            )):
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 778, "m_identifier": add(ref),
                    "m_primaryName": add("Swatch"), "m_backgroundColor.cw": fill,
                    "m_buttonOpacity": 1, "m_frame.cg": rect(idx*45, top+44, 40, 24),
                }))
            score_id = 'hitRow' if state_text else 'counter0'
            script = (
                "button color #'initial'\n"
                "$a = COUNT INSTANCES WHERE ROW = #'baseRow'\n"
                f'$b = count instances where row = #"{score_id}"\n'
                "$r = $b / $a * 100\n"
                'SHOW ROUND ($r,0) + "%"\n'
                "if ($r >= 80, button color #'above')\n"
                "if ($r >= 60 and $r < 79, button color #'middle')\n"
                "if ($r < 60, button color #'below')\n"
                "if ($a = 0 and $b = 0, button color #'initial')"
            )
            panel = {
                "m_codeButtonType": 777, "m_primaryName": add("Conversion"),
                "m_identifier": add("rate"), "m_showTitle": True,
                "m_scriptData": add({**code, "script_code": add(script)}),
                "m_frame.cg": rect(410, top, 180, 40),
            }
            if instance_counts:
                panel["m_hotkey"] = assigned_key("r", 0, "r", 15)
            buttons["NS.objects"].append(add(panel))
            if filters:
                # Anonymous, synthetic display controls. No role is decoded
                # from these kinds. No actual native links are asserted.
                tests = []
                for i, title in enumerate(("Pass", "Other", "Absent")):
                    key = "option" + str(i)
                    tests.append(f'if (button #"{key}" state = 1, $choice = #"{key}")')
                    buttons["NS.objects"].append(add({
                        "m_codeButtonType": 860 + i, "m_primaryName": add(title),
                        "m_identifier": add(key), "m_frame.cg": rect(150*i, 665, 140, 30),
                    }))
                expression = "\n".join(['$choice = ""', *tests, "rename $choice",
                                        "show $choice", 'show count $choice where row = #"row_ref"'])
                buttons["NS.objects"].append(add({
                    "m_codeButtonType": 899, "m_primaryName": add(""),
                    "m_identifier": add("dynamic_filter"), "m_showTitle": True,
                    "m_scriptData": add({**code, "script_code": add(expression)}),
                    "m_frame.cg": rect(450, 665, 140, 30),
                }))
    if variant == "label-fans":
        # Only the 9 UID triples, role/kind and application order are observations
        # (docs/sportscode-acceptance.md). All other fields are synthetic.
        members[:] = ["$null"] + [0] * 405
        objects[1]["$class"] = plistlib.UID(len(objects))
        objects.append({"$classname": "FixtureFamilyA", "$classes": ["FixtureFamilyA"]})
        items, edges = [], []
        keys = iter(zip("vbkjhgfdsawer", (9, 11, 40, 38, 4, 5, 3, 2, 1, 0, 13, 14, 15)))

        def control(uid, name, group):
            letter, keycode = next(keys)
            n = len(items)
            fields = {
                "m_codeButtonType": int(group is not None), "m_primaryName": add(name),
                "m_identifier": add(name), "m_showTitle": True, "m_showHotkey": True,
                "m_applyLabelBeforeDeactivations": False,
                "m_frame.cg": rect(8 + 120 * (n % 4), 5 + 40 * (n // 4), 112, 32),
                "m_hotkey": add({"m_keyEvent": add({
                    "NSKeys": add(letter), "NSUnmodKeys": add(letter),
                    "NSKeyCode": keycode, "NSModifierFlags": 0,
                })}),
            }
            if group is not None:
                fields["m_secondaryName"] = add(group)
            members[uid] = fields
            items.append(plistlib.UID(uid))

        control(1, "Open", None)
        for target, sources in [
            (2, [(395, 186), (398, 209), (399, 232)]),
            (78, [(400, 255), (401, 278), (402, 301)]),
            (53, [(403, 324), (404, 347), (405, 370)]),
        ]:
            control(target, f"P{target}", "Category")
            for ref, src in sources:
                control(src, f"D{src}", "Direction")
                members[ref] = {"m_type": add(1), "m_fromButton": plistlib.UID(src),
                                "m_toButton": plistlib.UID(target)}
                edges.append(plistlib.UID(ref))
        inner["$top"] = {"m_codeButtons": add({"NS.objects": items}),
                         "m_codeButtonLinks": add({"NS.objects": edges})}
    if variant in ("writer-choice", "zone-labels", "period-labels", "push-pair", "writer-palette", "writer-data", "writer-exit", "writer-state", "push-timing", "push-group", "push-clock", "push-name", "push-fork", "push-switch", "push-handoff", "guarded-flow", "document-output", "Play", "Review", "Joint", "Stats"):
        # The effect lives on the destination. Deliberately save it before
        # its trigger, with no numerical link and no title matching the ID.
        items = []
        controls = (
            ("shadow", "Companion", "k", 40, 'if (button #"A" state = 1, PUSH BUTTON DOWN )'),
            ("A", "Trigger", "u", 32, None),
            ("observe", "Observation", "i", 34, "IF (BUTTON #'release7' STATE=1, PUSH BUTTON UP)"),
            ("release7", "Boundary", "g", 5, None),
            ("marker", "", "v", 9, 'IF (BUTTON #"shadow" STATE=1, RENAME "Noted")'),
            ("play3", "Started", "d", 2, 'IF (BUTTON #"phase2" STATE=1, PUSH BUTTON DOWN)'),
            ("phase2", "Series", "b", 11, None),
            ("override", "Ended", "x", 7, None),
            ("invalid", "Ignored", "q", 12, 'IF (BUTTON #"A" STATE=1, PUSH BUTTON DOWN)\nUNKNOWN'),
        )
        groups = {4: "Review", 5: "Play", 7: "Play"}
        leads = {0: .25}
        if variant == "zone-labels":
            controls = (
                ("zind", "Waiting", "g", 5,
                 '$area = BUTTON NAME "sector"\n'
                 '$cut = START INSTANCES WHERE ROW = "Zone boundary" LIMIT -1,1\n'
                 '$n = COUNT INSTANCES WHERE ROW = "Zone tally" AND START TIME >= $cut\n'
                 '$next = $n + 1\n$caption = $next + ". " + $area\n'
                 '$kind = BUTTON NAME "display"\n'
                 '$cnt = COUNT INSTANCES WHERE ROW = "Zone boundary"\n'
                 '$tmp = $kind + " " + $cnt\n$kind = BUTTON NAME "display"\n'
                 'RENAME $caption\nRENAME GROUP $kind'),
                ("display", "Current", "", 0,
                 '$l = COUNT "Inside" WHERE ROW = "Zone boundary"\n'
                 '$r = COUNT "Outside" WHERE ROW = "Zone boundary"\n'
                 '$near = BUTTON NAME "left" + " " + $l\n'
                 '$far = BUTTON NAME "right" + " " + $r\n'
                 'IF (BUTTON #\'left\' STATE=1, RENAME $near)\n'
                 'IF (BUTTON #"right" STATE=1, RENAME $far)'),
                ("sector", "Wing", "", 0, None),
                ("left", "Inbound", "h", 4, None),
                ("right", "Outbound", "k", 40, None),
                ("mark", "Zone boundary", "s", 1, None),
                ("step", "Zone tally", "m", 46, None),
                ("inside", "Inside", "f", 3, None),
                ("intersection", "Paired", "", 0,
                 '$matched = COUNT "Side":"Inside" AND "Inbound 1":"2. Wing" WHERE ROW = "Inbound"\nSHOW $matched'),
            )
            groups = {0: "Initial", 1: "Data", 2: "Data", 7: "Side", 8: "Data"}
            leads = {}
        if variant == "period-labels":
            head = ('$begin = START INSTANCES WHERE ROW = "Boundary mark" LIMIT 0,1\n'
                    '$steps = COUNT INSTANCES WHERE ROW = "Pulse row"\n'
                    '$title = "Opening " + (2 + $steps)\n')
            controls = (
                ("mark", "Boundary mark", "s", 1, None),
                ("step", "Pulse row", "m", 46, None),
                ("event", "Tagged play", "d", 2, None),
                ("all", "Waiting", "j", 38, head +
                 '$unused = COUNT INSTANCES WHERE ROW = "Boundary mark"\n'
                 'IF ($begin > 0, RENAME $title)'),
                ("part", "Waiting", "o", 31, head +
                 '$last = START INSTANCES WHERE ROW = "Boundary mark" LIMIT -1,-1\n'
                 '$after = COUNT INSTANCES WHERE ROW = "Pulse row" AND START TIME > $last\n'
                 '$late = "Closing " + (21 + $after)\n'
                 '$steps = COUNT INSTANCES WHERE ROW = "Boundary mark"\n'
                 'IF ($begin = $last, RENAME $title)\n'
                 'IF ($last > $begin, RENAME $late)'),
            )
            groups = {3: "All pulses", 4: "Current period"}
            leads = {}
        if variant in ("writer-palette", "writer-data"):
            # State, caption, and palette come from independent identifiers.
            # No numeric edge is needed to read the state of a label writer.
            controls = (
                ("turn", "", "d", 2,
                 '$left="View " + #"northLabel" + "!"\n'
                 '$right="View " + #"southLabel" + "!"\n\n'
                 'IF (BUTTON #"northRun" STATE=1, RENAME $left)\n'
                 'IF (BUTTON #"southRun" STATE=1, RENAME $right)\n\n'
                 'IF (BUTTON #"southRun" STATE=1, BUTTON COLOR #"blue")\n'
                 'IF (BUTTON #"northRun" STATE=1, BUTTON COLOR #"gold")'),
                ("northRun", "First run", "s", 1,
                 '$value="First"\nIF (BUTTON #"northRun" STATE=1, ADD LABEL "Run":$value WITH ID "run1")'),
                ("southRun", "Second run", "m", 46, None),
                ("southLabel", "South", "j", 38, None),
                ("northLabel", "North", "o", 31, None),
                ("blue", "Tint", "i", 34, None),
                ("gold", "Tint", "l", 37, None),
            )
            groups = {3: "Sector", 4: "Sector", 5: "Color", 6: "Color"}
            leads = {0: 2.}
        if variant == "writer-choice":
            controls = (
                ("manual", "Pending", "o", 31,
                 '$tag=""\n$group=""\n'
                 'IF (BUTTON #"side" STATE=1, $tag="Wide, left", $tag="Inside")\n'
                 'IF (BUTTON "Direction" STATE=1, $group="Review wide", $group="Review narrow")\n'
                 'RENAME $tag\nRENAME GROUP $group'),
                ("write", "Event result", "d", 2,
                 '$state=BUTTON #"side" STATE\n'
                 'IF ($state=1, $kind="Wide, left", $kind="Inside")\n'
                 'IF (BUTTON #"hold" STATE=1 OR BUTTON "Phase run" STATE=0, EXIT)\n'
                 'IF (BUTTON #"write" STATE=1, ADD LABEL "Observed":$kind WITH ID "one")'),
                ("side", "Direction", "m", 46, None),
                ("hold", "Lock", "j", 38, None),
                ("run", "Phase run", "s", 1, None),
            )
            if conditional:
                controls = (
                    (*controls[0][:4],
                     '$tag=""\n$group=""\n$first="Wide"\n$base="Review"\n'
                     'IF (BUTTON #"side" STATE=1 OR BUTTON #"backup" STATE=1, $tag=$first+", left", $tag="In"+"side")\n'
                     'IF (BUTTON "Direction" STATE=1 AND BUTTON #"backup" STATE=0, $group=$base+" wide", $group=$base+" narrow")\n'
                     'RENAME $tag\nRENAME GROUP $group'),
                    (*controls[1][:4],
                     '$state=BUTTON #"side" STATE\n$first="Wide"\n'
                     'IF ($state=1 OR BUTTON #"backup" STATE=1, $kind=$first+", left", $kind="In"+"side")\n'
                     'IF (BUTTON #"hold" STATE=1 OR BUTTON "Phase run" STATE=0, EXIT)\n'
                     'IF (BUTTON #"write" STATE=1, ADD LABEL "Observed":$kind WITH ID "one")'),
                    *controls[2:], ("backup", "Substitute", "b", 11, None),
                    ("lamp", "Indicator", "x", 7, 'SHOW "Tracking"\nIF (BUTTON #"side" STATE=0, OUTPUT COLOR (0,0,100), OUTPUT COLOR (100,0,0))'),
                )
            groups = {0: "Choice"}
            leads = {1: .25}
        if variant == "writer-exit":
            # Identity reads point to a script that writes labels but cannot rename.
            controls = (
                ("report", "Audit", "o", 31, 'RENAME BUTTON NAME "source" + " / " + CODE ID "Lead"'),
                ("mark", "Mark", "d", 2,
                 '$from=BUTTON NAME "source"\n$ref=CODE ID "Lead"\n'
                 '$owner=$THIS_BUTTON + " / " + $BUTTON_ID\n$locked=BUTTON #"hold" STATE\n'
                 'IF ($locked=1, EXIT)\nIF (BUTTON "Lead" STATE=0, EXIT)\n'
                 'IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL "From":$from WITH ID "p1")\n'
                 'IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL "Ref":$ref WITH ID "p2")\n'
                 'IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL $owner WITH ID "p3")'),
                ("hold", "Hold", "j", 38, None),
                ("session", "Session", "s", 1, None),
                ("source", "Lead", "m", 46,
                 '$entry="Entry"\nIF (BUTTON #"source" STATE=1, ADD LABEL "Start":$entry WITH ID "entry")'),
            )
            groups = {0: "Panel"}
            leads = {1: .25}
        if variant == "writer-state":
            # Reverse dependencies in the archive. Only explicit scripts
            # connect the controls, never numeric links or display order.
            controls = (
                ("outcome", "Finish", "d", 2,
                 '$v="Kept"\n$check = BUTTON "Decision" STATE\n'
                 'IF (BUTTON #"outcome" STATE=1 AND $check=1 AND BUTTON #"origin_1" STATE=1, ADD LABEL "Outcome":$v WITH ID "finish")'),
                ("reader", "Decision", "g", 5,
                 '$a="Inside"\n$b="Outside"\n'
                 'IF (BUTTON #"reader" STATE=1 AND BUTTON #"origin_1" STATE=1, ADD LABEL "Choice":$a WITH ID "call")\n'
                 'IF (BUTTON #"reader" STATE=1 AND BUTTON #"origin_1" STATE=0, ADD LABEL "Choice":$b WITH ID "call")'),
                ("origin_1", "Build up", "l", 37,
                 '$own=($this_button)\n$word="Open"\n'
                 'IF (BUTTON $own STATE=1, BUTTON COLOR #"green")\n'
                 'IF (BUTTON $own STATE=1, SHOW $word)\n'
                 'IF (BUTTON $own STATE=1 AND BUTTON #"phase" STATE=1, ADD LABEL "Flow":$word WITH ID "flow")'),
                ("phase", "Phase", "u", 32, None),
                ("restart", "Restart", "k", 40, None),
                ("common", "Live play", "i", 34,
                 '$r=BUTTON "Restart" STATE\n'
                 'IF (BUTTON #"phase" STATE=1, PUSH BUTTON DOWN)\nIF ($r=1, PUSH BUTTON DOWN)'),
                ("fast", "Quick", "o", 31, 'IF (BUTTON #"restart" STATE=1, PUSH BUTTON DOWN)'),
                ("status", "Status", "x", 7, 'SHOW BUTTON #"reader" STATE'),
                ("green", "Accent", "b", 11, None),
            )
            groups = {5: "Kind", 6: "Pace", 7: "Display", 8: "Palette"}
            leads = {0: .25, 4: .5}
        if variant == "push-timing":
            # A transition ends the original possession. Acquisition is an
            # event in its own right, with no instruction starting a new phase.
            controls = (
                ("owner", "A possession", "u", 32, 'IF (BUTTON #"gain_1" STATE=1, PUSH BUTTON UP)'),
                ("event_1", "A PK", "k", 40, None),
                ("set_2", "A lineout", "l", 37, None),
                ("gain_1", "B acquisition", "g", 5, None),
                ("phase", "Penalty", "i", 34, 'IF (BUTTON #"event_1" STATE=1, PUSH BUTTON DOWN)'),
                ("result", "Retained", "o", 31, 'IF (BUTTON "A lineout" STATE=1, PUSH BUTTON DOWN)'),
                ("note", "Own throw", "d", 2, '$on = BUTTON #"set_2" STATE\nIF ($on = 1, PUSH BUTTON DOWN)'),
                ("extra", "Secured", "b", 11, 'IF (BUTTON #"set_2" STATE=1, PUSH BUTTON DOWN)'),
                ("different", "A PK", "x", 7, None),
            )
            groups = {4: "Restart", 5: "Result", 6: "", 7: ""}
            leads = {1: 2., 2: .25}
        if variant == "push-group":
            controls = (
                ("angle1", "Lane", "k", 40, 'if (button #"begin7" state = 1, PUSH BUTTON DOWN)'),
                ("begin7", "Entry", "u", 32, 'SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)'),
                ("angle2", "Zone", "l", 37, '$gate = BUTTON #"begin7" STATE\nIF ($gate = 1, PUSH BUTTON DOWN)'),
                ("def1", "First", "i", 34, 'IF (BUTTON #"close4" STATE=1, PUSH BUTTON UP)'),
                ("def2", "Second", "o", 31, "$end = button #'close4' state\nIF ($end = 1, PUSH BUTTON UP)"),
                ("close4", "Exit", "g", 5, None),
                ("who", "Inside", "d", 2, 'IF (BUTTON #"tag8" STATE=1, PUSH BUTTON DOWN)'),
                ("tag8", "Decision", "b", 11, None),
                ("how", "Left", "x", 7, '$tag = button #"tag8" state\nIF ($tag=1, PUSH BUTTON DOWN)'),
            )
            groups = {6: "Place", 8: "Side"}
            leads = {0: .25, 2: .5}
        if variant == "push-handoff":
            # Each receiver owns both conditions. Deliberately put DOWN's
            # receiver first and use a mixture of aliases, IDs and names.
            controls = (
                ("late8", "Second phase", "k", 40,
                 '$next = BUTTON "Change" STATE\nIF ($next=1,PUSH BUTTON DOWN)\n'
                 'IF (BUTTON #"end7" STATE=1,PUSH BUTTON UP)'),
                ("start1", "First marker", "u", 32, None),
                ("early2", "First phase", "l", 37,
                 'IF (BUTTON #"start1" STATE=1,PUSH BUTTON DOWN)\n'
                 'IF (BUTTON #"swap3" STATE=1,PUSH BUTTON UP)'),
                ("swap3", "Change", "g", 5, None),
                ("end7", "Final marker", "i", 34, None),
                ("phaseLabel", "", "v", 9,
                 'IF (BUTTON #"early2" STATE=1 AND BUTTON #"late8" STATE=0, RENAME "Opening")\n'
                 'IF (BUTTON #"late8" STATE=1 AND BUTTON #"early2" STATE=0, RENAME "Closing")'),
                ("monitor", "Current", "x", 7, 'SHOW BUTTON #"late8" STATE'),
            )
            groups = {5: "Period", 6: "Read"}
            leads = {0: .25, 2: .5}
        if variant == "push-switch":
            controls = (
                ("lane", "Lane alpha", "k", 40,
                 '$a = BUTTON #"entry_1" STATE\n$b = BUTTON "Finish" STATE\n'
                 'IF ($a=1,PUSH BUTTON DOWN)\nIF ($b=1,PUSH BUTTON UP)\n'
                 'IF (BUTTON #"aux" STATE=1,PUSH BUTTON DOWN)'),
                ("entry_1", "Begin", "u", 32, None),
                ("side", "Lane beta", "l", 37,
                 'IF (BUTTON #"finish_2" STATE=1,PUSH BUTTON UP)\nIF (BUTTON "Begin" STATE=1,PUSH BUTTON DOWN)'),
                ("finish_2", "Finish", "g", 5, None),
                ("aux", "Repeat", "i", 34, None),
                ("observe_1", "Observe", "o", 31,
                 '$v="Together"\n$from = BUTTON NAME "entry_1"\n'
                 '$pair = $from + " / " + #"finish_2"\n'
                 '$both = BUTTON #"observe_1" STATE\n'
                 'IF ($both=1 AND BUTTON #"lane" STATE=1 AND BUTTON "Lane beta" STATE=1, ADD LABEL "Check":$v WITH ID "j1")\n'
                 'IF ($both=1 AND BUTTON #"lane" STATE=1 AND BUTTON "Lane beta" STATE=1, ADD LABEL "Route":$pair WITH ID "j2")\n'
                 'IF ($both=1, SHOW $pair)'),
                ("meter", "State", "x", 7, 'SHOW BUTTON #"lane" STATE'),
            )
            groups = {6: "Read"}
            leads = {0: .25, 2: .5}
        if variant == "push-fork":
            # No raw link types. Children precede parents and the two arms
            # use different names, IDs, leads, deadlines and button keys.
            controls = (
                ("angle", "Detail", "l", 37, 'IF (BUTTON #"phase" STATE=1,PUSH BUTTON DOWN WITH DELAY 1)'),
                ("phase", "Phase", "k", 40, '$a=BUTTON #"entry" STATE\nIF ($a=1,PUSH BUTTON DOWN WITH DELAY 1)'),
                ("entry", "Open review", "u", 32, None),
                ("segment", "Segment", "d", 2, 'IF (BUTTON "Wide" STATE=1,PUSH BUTTON DOWN WITH DELAY 1)'),
                ("wide", "Wide", "i", 34, 'IF (BUTTON "Open review" STATE=1,PUSH BUTTON DOWN)'),
                ("early", "Early", "x", 7, 'IF (BUTTON "Close review" STATE=1,PUSH BUTTON UP WITH DELAY 2)'),
                ("late", "Late", "o", 31, 'IF (BUTTON #"exit" STATE=1,PUSH BUTTON UP WITH DELAY 3)'),
                ("exit", "Close review", "g", 5, None),
                ("mark", "", "v", 9, 'IF (BUTTON #"angle" STATE=1,RENAME "Checked")'),
            )
            groups = {8: "Review"}
            leads = {1: .25, 3: .5}
        if variant == "Stats":
            # Independent synthetic archive. These rows are committed by
            # push-group, push-name and Play on the same front timeline.
            common = '$left=length instances where row = #"phase1"\n$right=length instances where row = #"phase2"\n'
            controls = (
                ("entryCount", "Entry", "u", 32, 'show count instances where row = $this_button'),
                ("tagCount", "Drive", "g", 5, 'show count label #"result" where row = $this_button'),
                ("result", "Checked", "e", 14, None),
                ("elapsed", "Pursuit", "t", 17, '$a = length instances where row = $this_button\nshow timer ($a,0)'),
                ("phase1", "Open phase", "k", 40, common + 'show round ($left/($left+$right)*100,0) + "%"'),
                ("phase2", "Mark point", "l", 37, common + 'show round ($right/($left+$right)*100,0) + "%"'),
                ("events", "Occurrences", "i", 34, 'SHOW COUNT "State":"Checked"'),
                ("allEvents", "All phase labels", "o", 31, 'SHOW COUNT "Phase":""'),
                ("scenes", "Phase scenes", "p", 35, 'SHOW COUNT "Phase".""'),
                ("on", "Monitor", "x", 7, 'SHOW BUTTON #"entryCount" STATE'),
                ("flagRate", "Flag", "w", 13,
                 '$n=count instances where row = #"flagRate"\n'
                 '$m=count label #"inside" where row = #"flagRate"\n'
                 'show round ($m/$n*100,0) + "%"'),
                ("inside", "Inside", "v", 9, None),
            )
            groups = {2: "State", 9: "Status", 11: "Place"}
            leads = {}
        if variant == "Play":
            # This document is opened first. Its second label relays the
            # active title through a variable and one immutable SHOW.
            controls = (
                ("start", "Drive", "u", 32, None),
                ("relay", "Result", "x", 7, '$v=BUTTON "flow"\nSHOW $v + " phase"'),
                ("flow", "", "v", 9, '$title=""\nIF (BUTTON #"start" STATE=1, $title="Fast")\nRENAME $title\nSHOW $title'),
                ("mark", "Old", "g", 5,
                 '$on = BUTTON #"start" STATE\n'
                 '$note = ""\nIF ($on=1, $note=CODE "Result")\n'
                 'IF ($on=1, MOVE BUTTON FRONT, MOVE BUTTON BACK)\n'
                 'IF ($on=1, RENAME "Local " + $note)\n'
                 'IF ($on=1, SHOW $note)\n'
                 'IF ($on=1, BUTTON COLOR #"section")'),
                ("text", "Total", "o", 31, 'SHOW "Entry"'),
                ("break", "Timeout", "t", 17, None),
                ("player1", "Checked", "e", 14, None),
                ("player2", "Review Fast phase", "y", 16, None),
                ("section", "Context", "p", 35, None),
                ("score", "Score", "i", 34,
                 '$a = #"player1"\n$b = BUTTON NAME "player2"\n$row = #"start"\n'
                 '$total = COUNT $a OR $b WHERE ROW = $row\nSHOW $total'),
                ("selection", "Evidence", "w", 13,
                 '$a = #"player1"\n$b = #"player2"\n$row = #"start"\n'
                 '$clips = $a OR $b WHERE ROW = $row\nSHOW COUNT $clips\nSHOW $clips'),
                ("tags", "Label total", "f", 3, '$all = LABELS IN INSTANCES WHERE ROW = "Drive"\nSHOW COUNT $all'),
                ("confirmed", "Exact pair", "h", 4, 'SHOW COUNT "Timeout"."Both Fast phase"'),
                ("difference", "Difference", "a", 0,
                 '$miss = COUNT "Absent" WHERE ROW = "Drive"\n$made = COUNT "Checked" WHERE ROW = "Drive"\n'
                 'SHOW $made\nIF($made > $miss, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))'),
                ("signal", "Confirm", "s", 1,
                 '$on = BUTTON #"start" STATE\n'
                 'IF ($on = 1, MOVE BUTTON FRONT, MOVE BUTTON BACK)\n'
                 'IF ($on = 1, BUTTON OPACITY 100, BUTTON OPACITY 40)\n'
                 'IF ($on < 1, EXIT)\n'
                 'TEXT COLOR (100,0,0)\nBUTTON COLOR (0,100,0,50)\n'
                 'SHOW "OK " + $BUTTON_ID\nOUTPUT COLOR (0,0,100)'),
                ("contextual", "", "j", 38,
                 '$a = BUTTON #"start" STATE\n$b = BUTTON "Timeout" STATE\n'
                 '$source = BUTTON NAME "section"\n$note = @"text"\n'
                 '$value = $source + " " + $note\n'
                 'IF ($a = 1 OR $b = 1, BUTTON OPACITY 100, BUTTON OPACITY 25)\n'
                 'IF ($a = 0, MOVE BUTTON BACK)\n'
                 'IF ($a = 1 AND $b = 1, MOVE BUTTON BACK)\n'
                 'IF ($a = 1 AND $b = 0, MOVE BUTTON FRONT)\n'
                 'IF ($a = 0, EXIT)\n'
                 'IF ($b = 0, RENAME GROUP "Decision")\n'
                 'IF ($b = 0, RENAME $value)\n'
                 'IF ($a = 1 AND $b = 0, SHOW $value)\n'
                 'IF ($a=0, OUTPUT COLOR (0,0,0))\n'
                 'IF ($a=1, OUTPUT COLOR (0,0,100))'),
                ("missing", "Without review", "n", 45, 'SHOW COUNT NOT "Checked" WHERE ROW = "Drive"'),
                ("union", "Review set", "m", 46,
                 '$clips = "Checked" OR "Review Fast phase" OR "Local Fast phase" WHERE ROW = "Drive"\nSHOW COUNT $clips'),
            )
            groups = {1: "Meter", 2: "Stage", 3: "Same", 4: "Value", 6: "First", 7: "Second", 8: "Area", 14: "Review", 15: "Original"}
            leads = {}
        if variant in ("Review", "Joint"):
            controls = (
                ("other", "Old", "u", 32, 'RENAME "Review " + @"read"'),
                ("read", "Read", "l", 37, '$var = BUTTON "relay" IN WINDOW "Play"\nshow $var'),
                ("guard", "Waiting", "d", 2, 'IF (BUTTON "Drive" STATE IN WINDOW "Play" = 1, RENAME "Checked")'),
                ("bad", "Never", "q", 12, 'RENAME BUTTON "relay" IN WINDOW "Elsewhere"'),
                ("caption", "Heading", "o", 31, 'SHOW BUTTON NAME "start" IN WINDOW "Play"'),
                ("meter", "Meter", "x", 7, 'SHOW BUTTON "Drive" STATE IN WINDOW "Play"'),
                ("static", "Text", "g", 5, '$stat = code "Total" IN WINDOW "Play"\nshow $stat'),
                ("phase", "Unbound", "b", 11,
                 '$on = BUTTON "Drive" STATE IN WINDOW "Play"\n'
                 '$name = BUTTON NAME "start" IN WINDOW "Play"\n'
                 'IF ($on = 1 AND BUTTON "Timeout" STATE IN WINDOW "Play" = 0, RENAME $name + " " + BUTTON "relay" IN WINDOW "Play")\n'
                 'RENAME GROUP BUTTON NAME "section" IN WINDOW "Play"'),
                ("total", "Scores", "i", 34, '$n = CODE "Score" IN WINDOW "Play"\nSHOW $n'),
                ("viaId", "By ID", "y", 16, 'SHOW BUTTON "score" IN WINDOW "Play"'),
                ("group", "Noted", "p", 35, 'RENAME GROUP BUTTON NAME "start" IN WINDOW "Play"'),
            )
            groups = {0: "Remote", 1: "Text", 2: "State", 3: "Other", 4: "Title", 5: "Monitor", 6: "Detail",
                      7: "Old group", 8: "Counter", 9: "Counter by ID", 10: "Saved group"}
            leads = {}
            if variant == "Joint":
                # Same drive name in two writer archives. Resolve each
                # explicitly and apply only to the reader's opener.
                controls = controls[:-1] + (
                    ("group", "Noted", "p", 35,
                     '$on = BUTTON "Drive" STATE IN WINDOW "Play"\n'
                     'IF ($on=1, RENAME GROUP BUTTON NAME "start" IN WINDOW "Play")\n'
                     'IF ($on=0, RENAME GROUP BUTTON NAME "break" IN WINDOW "Play")\n'
                     'IF ($on=1, RENAME "Noted")'),
                    ("dual", "Locked", "j", 38,
                     '$held = BUTTON "Drive" STATE IN WINDOW "Play"\n'
                     'IF ($held=1 AND BUTTON "Drive" STATE IN WINDOW "Assist"=1, RENAME "Both " + BUTTON "relay" IN WINDOW "Assist")\n'
                     'IF ($held=1 OR BUTTON "Drive" STATE IN WINDOW "Assist"=1, RENAME GROUP BUTTON NAME "break" IN WINDOW "Assist")\n'
                     'IF ($held=1, SHOW CODE "Result" IN WINDOW "Play" + " / " + BUTTON "relay" IN WINDOW "Assist")'),
                    ("reference", "Identifier", "k", 40,
                     '$id = CODE ID "Drive" IN WINDOW "Assist"\nSHOW $id'),
                    ("monitor", "Partner score", "m", 46,
                     'SHOW CODE "Score" IN WINDOW "Assist"\n'
                     'IF (BUTTON "Drive" STATE IN WINDOW "Assist"=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))'),
                    ("idle", "Running", "r", 15,
                     '$running = BUTTON "Drive" STATE IN WINDOW "Assist"\n'
                     'IF ($running=1, SHOW "1", SHOW "0")\n'
                     'IF ($running=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))'),
                    ("tagsRelay", "Label tally", "a", 0, 'SHOW BUTTON "tags" IN WINDOW "Play"'),
                )
                controls += (
                    ("conditionalCount", "Current", "c", 8,
                     '$main = BUTTON "Drive" STATE IN WINDOW "Play"\n'
                     '$assist = BUTTON "Drive" STATE IN WINDOW "Assist"\n'
                     '$total = BUTTON "tags" IN WINDOW "Play"\n'
                     'IF ($main=0, EXIT)\n'
                     'IF ($assist=1, SHOW $total, SHOW CODE "Score" IN WINDOW "Assist")\n'
                     'IF ($assist=1 AND $main=1, OUTPUT COLOR (0,100,0))\n'
                     'IF ($assist=0 OR $main=0, OUTPUT COLOR (100,0,0))'),
                    ("contextLabel", "Unavailable", "z", 6,
                     '$main = BUTTON "Drive" STATE IN WINDOW "Play"\n'
                     '$assist = BUTTON "Drive" STATE IN WINDOW "Assist"\n'
                     'IF ($main=0, EXIT)\n'
                     'IF ($assist=1, RENAME "Pair", RENAME "Solo")\n'
                     'RENAME GROUP BUTTON NAME "start" IN WINDOW "Play"\n'
                     'IF ($assist=1 OR $main=0, SHOW "Joint")\n'
                     'IF ($main=1 AND $assist=0, SHOW "Single")'),
                )
                groups.update({11: "Not used", 12: "ID", 13: "Result", 14: "Live", 15: "Relay",
                               16: "Status", 17: "Context"})
        if variant == "document-output":
            # Authored names, script IDs, visible text and keys differ.
            # The reader precedes the provider in the archive.
            controls = (
                ("receiver", "Old", "v", 9, 'RENAME CODE "Readout" + " check"\nRENAME GROUP CODE ID "TOTAL"'),
                ("observe", "Mark", "o", 31, '$v=CODE "Readout"\nIF (BUTTON #"observe" STATE=1, ADD LABEL "Phase":$v WITH ID "x1")'),
                ("readout", "Readout", "x", 7, '$stat = code "TOTAL"\nshow $stat'),
                ("channel", "TOTAL", "d", 2, 'SHOW @"caption" + " play"'),
                ("caption", "Caption", "l", 37, 'SHOW #"side" + " attack"'),
                ("side", "East", "i", 34, None),
                ("base", "Track", "u", 32, None),
                ("loop", "Blocked", "q", 12, 'RENAME CODE "Blocked"'),
                ("summary", "Info", "a", 0,
                 '$from=BUTTON NAME "side" + "/" + CODE ID "TOTAL"\n'
                 '$to=BUTTON "relay" + "/" + @"caption"\n'
                 'IF (BUTTON #"base" STATE=1, SHOW $to, SHOW $from)\n'
                 'IF (BUTTON #"base" STATE=1, BUTTON COLOR (100,0,0), BUTTON COLOR (0,0,100))'),
                ("token", "Identity", "b", 11, 'SHOW $THIS_BUTTON + "/" + $BUTTON_ID + "/" + CODE "Relay"'),
                ("relay", "Relay", "z", 6, '$stat = BUTTON "readout"\nSHOW $stat'),
            )
            groups = {0: "Review", 2: "Meter", 3: "Other", 4: "Visible", 5: "Side", 7: "Hold"}
            leads = {}
        if variant == "push-clock":
            # Receivers precede triggers. The last step is immediate.
            controls = (
                ("last", "Trail", "i", 34, 'IF (BUTTON #"step2" STATE = 1, PUSH BUTTON DOWN)'),
                ("step2", "Lane two", "l", 37, "$on = button #'step1' state\nIF ($on = 1, PUSH BUTTON DOWN WITH DELAY 1)"),
                ("step1", "Lane one", "k", 40, 'if (button #"begin" state = 1, PUSH BUTTON DOWN WITH DELAY 1)'),
                ("begin", "Start sequence", "u", 32, None),
                ("stopMe", "Timed interval", "o", 31, 'if (button #"A" state = 1, PUSH BUTTON UP WITH DELAY 3)'),
                ("A", "Signal", "g", 5, None),
            )
            groups = {}
            leads = {2: .25}
        if variant == "push-name":
            controls = (
                ("lane", "Pursuit", "k", 40, 'if (button "Open phase" state = 1, PUSH BUTTON DOWN)'),
                ("", "Open phase", "u", 32, None),
                ("meter", "Active", "l", 37, 'SHOW BUTTON "Pursuit" STATE'),
                ("def", "Previous", "i", 34, '$exit = BUTTON "Boundary line" STATE\nIF ($exit=1, PUSH BUTTON UP)'),
                ("written", "Mark point", "o", 31, '$v="In play"\n$source=BUTTON "Open phase" STATE\nIF (BUTTON "Mark point" STATE = 1 AND $source = 1, ADD LABEL "Phase":$v WITH ID "t1")'),
                ("", "Boundary line", "g", 5, None),
                ("who", "Inside", "d", 2, 'IF (BUTTON "Flag" STATE=1,PUSH BUTTON DOWN)'),
                ("", "Flag", "b", 11, None),
                ("display", "Flag check", "x", 7, '$s=BUTTON "Mark point" STATE\nSHOW $s'),
            )
            groups = {2: "Monitor", 6: "Place", 8: "Read"}
            leads = {0: .25}
        if variant == "guarded-flow":
            # Read by ID across three layers. No native link types are asserted.
            controls = (
                ("watch", "Running", "x", 7, 'SHOW BUTTON #"timer" STATE'),
                ("mark", "", "l", 37, 'IF (BUTTON #"timer" STATE=1, RENAME "Verified")'),
                ("timer", "", "o", 31,
                 '$a="Review " + #"near"\n$b="Review " + #"far"\n'
                 'IF (BUTTON #"two" STATE=0 AND BUTTON #"one" STATE=1, RENAME $a)\n'
                 'IF (BUTTON #"two" STATE=0 AND BUTTON #"one" STATE=1, BUTTON COLOR (0,80,40))\n'
                 'IF (BUTTON #"one" STATE=0 AND BUTTON #"two" STATE=1, RENAME $b)\n'
                 'IF (BUTTON #"one" STATE=0 AND BUTTON #"two" STATE=1, BUTTON COLOR (40,20,0))'),
                ("one", "First", "u", 32, '$a="Track " + #"near"\nRENAME $a'),
                ("two", "Second", "w", 13, '$b="Track " + #"far"\nRENAME $b'),
                ("near", "Near", "k", 40, None),
                ("far", "Far", "i", 34, None),
                ("sample", "Sample", "g", 5,
                 '$near = #"near"\n$far = #"far"\n$idle = "Idle"\n'
                 '$clock = BUTTON #"timer" STATE\n'
                 'IF ($clock=1 AND BUTTON #"one" STATE=1 AND BUTTON #"sample" STATE=1 AND BUTTON #"two" STATE=0, ADD LABEL "Route":$near WITH ID "r1")\n'
                 'IF ($clock=1 AND BUTTON #"one" STATE=0 AND BUTTON #"sample" STATE=1 AND BUTTON #"two" STATE=1, ADD LABEL "Route":$far WITH ID "r1")\n'
                 'IF (BUTTON #"sample" STATE=1 AND $clock=0, ADD LABEL $idle WITH ID "r1")'),
            )
            groups = {0: "Monitor", 1: "Review"}
            leads = {2: .25}
        for i, (identifier, title, key, position, script) in enumerate(controls):
            item = {
                "m_codeButtonType": int(i in groups), "m_primaryName": add(title),
                "m_identifier": add(identifier), "m_showTitle": True,
                "m_frame.cg": rect(10 + 175 * (i % 3), 12 + 58 * (i // 3), 160, 45),
                "m_showHotkey": True,
                "m_hotkey": add({"m_keyEvent": add({
                    "NSKeys": add(key), "NSUnmodKeys": add(key),
                    "NSKeyCode": position, "NSModifierFlags": 0,
                })}),
            }
            if variant == "writer-choice" and conditional and versioned and identifier == "write":
                # Reuse the same state in the choice and each write. The
                # tracking ID and expected timeline stay identical.
                script = script.rsplit("\n", 1)[0] + (
                    '\nIF (BUTTON #"write" STATE=1 AND $state=0, ADD LABEL "Observed":$kind WITH ID "one")'
                    '\nIF (BUTTON #"write" STATE=1 AND $state=1, ADD LABEL "Observed":$kind WITH ID "one")')
            if variant == "document-output" and identifier in ("summary", "token", "relay"):
                item.pop("m_hotkey")
                item["m_codeButtonType"] = 998
            if identifier == "lamp" and conditional:
                item.pop("m_hotkey")
                item["m_codeButtonType"] = 999
            if variant == "Play" and identifier in ("missing", "union"):
                item["m_frame.cg"] = rect(10 if identifier == "missing" else 185, 360, 160, 45)
            if variant == "Play" and identifier == "section":
                item["m_backgroundColor.cw"] = add({"NS.keys": [add(k) for k in "rgba"], "NS.objects": [add(n) for n in (0, .8, .4, 1)]})
            if variant == "Play" and identifier == "contextual":
                item["m_frame.cg"] = rect(185, 302, 220, 45)
            if not identifier:
                del item["m_identifier"]
            if i in groups:
                item["m_secondaryName"] = add(groups[i])
                if groups[i] != "Review":
                    item["m_applyLabelBeforeDeactivations"] = False
            else:
                item.update(m_hasCustomLeadTime=True, m_customLeadTime=leads.get(i, 0.),
                            m_hasLagTime=False, m_lagTimeIsReactive=False)
            if variant in ("writer-palette", "writer-data"):
                if identifier == "turn":
                    item.update(m_hasLagTime=True, m_lagTime=3., m_lagTimeIsReactive=False)
                if identifier in ("blue", "gold"):
                    rgb = (0, .2, 1) if identifier == "blue" else (1, .8, 0)
                    item["m_backgroundColor.cw"] = add({"NS.keys": [add(k) for k in "rgba"], "NS.objects": [add(n) for n in (*rgb, 1)]})
            if variant == "zone-labels" and groups.get(i) == "Data":
                item.pop("m_hotkey")
                item.pop("m_secondaryName")
                item.pop("m_applyLabelBeforeDeactivations")
                item["m_codeButtonType"] = 900 + i
            if variant == "writer-data":
                # Arbitrary, deliberately unsupported kinds, with no input routes.
                if i in groups:
                    item.pop("m_hotkey")
                    item.pop("m_secondaryName")
                    item.pop("m_applyLabelBeforeDeactivations")
                    item["m_codeButtonType"] = 20 + i
                if identifier == "northLabel":
                    script = 'BUTTON COLOR #"blue"'
                if identifier == "northRun":
                    script = script.replace('$value="First"', '$value="Via " + #"northLabel"')
            if variant == "writer-state":
                if identifier in ("outcome", "restart"):
                    item.update(m_hasLagTime=True, m_lagTime=3., m_lagTimeIsReactive=False)
                if identifier == "green":
                    item["m_backgroundColor.cw"] = add({"NS.keys": [add(k) for k in "rgba"], "NS.objects": [add(n) for n in (0, .8, .4, 1)]})
            if variant == "push-timing" and identifier in ("event_1", "set_2"):
                item.update(m_hasLagTime=True, m_lagTime=3., m_lagTimeIsReactive=identifier == "set_2")
            if variant == "guarded-flow" and identifier == "sample":
                item.update(m_hasLagTime=True, m_lagTime=1., m_lagTimeIsReactive=False)
            if variant == "guarded-flow" and identifier == "timer":
                item.update(m_hasLagTime=True, m_lagTime=3., m_lagTimeIsReactive=False)
            if empty and identifier in ("gold", "blue"):
                item.update(m_applyLabelBeforeDeactivations=False,
                            m_hasCustomLeadTime=False, m_customLeadTime=0.,
                            m_hasLagTime=False, m_lagTime=1., m_lagTimeIsReactive=True)
            if flags:
                # Data controls with independent art are not palette sources.
                if identifier in ("northLabel", "southLabel"):
                    art = {"width": 2, "height": 2,
                           "data": add({"NS.data": zlib.compress(bytes([90, 150, 220, 255]*4))})}
                    item.update(m_backgroundCGImage=add({
                        "NS.keys": [add(k) for k in art],
                        "NS.objects": [v if isinstance(v, plistlib.UID) else add(v) for v in art.values()],
                    }), m_buttonOpacity=1., m_applyLabelBeforeDeactivations=False,
                        m_hasCustomLeadTime=False, m_hasLagTime=False, m_lagTimeIsReactive=True)
                    script = 'BUTTON COLOR (25, 30, 45)' if identifier == "northLabel" else ""
                if identifier == "northRun":
                    script = None
                settings = {"script_regular_expression": False}
                if mixed:
                    if i == 0:
                        settings["script_regular_expression"] = True
                    if i == 1:
                        del settings["script_regular_expression"]
                    if i == 2:
                        settings["script_regular_expression"] = 0
                    if i == 3:
                        settings["script_regular_expression"] = add(False)
                if script is not None or empty:
                    settings["script_code"] = add(script or "")
                item["m_scriptData"] = add(settings)
            elif script or empty:
                item["m_scriptData"] = add({"script_code": add(script or "")})
            items.append(add(item))
        if variant == "Play":
            # A later sibling overlaps the labelled control exactly. Use
            # fixture-local kinds for artwork, never identify a vendor role.
            items.append(add({
                "m_identifier": add("underlay"), "m_codeButtonType": 1,
                "m_primaryName": add("Other"), "m_secondaryName": add("Review"),
                "m_frame.cg": members[items[14].data]["m_frame.cg"], "m_showTitle": True,
            }))
            for idx, literal in enumerate(("Drive", "Different")):
                art = {
                    "width": 2, "height": 2,
                    "data": add({"NS.data": zlib.compress(bytes([220, idx*160, 50, 255]*4))}),
                }
                items.append(add({
                    "m_identifier": add("art" + str(idx)), "m_codeButtonType": 901 + idx,
                    "m_primaryName": add("Art " + str(idx)), "m_showTitle": False,
                    "m_frame.cg": rect(10, 302, 48, 40),
                    "m_backgroundCGImage": add({
                        "NS.keys": [add(key) for key in art],
                        "NS.objects": [v if isinstance(v, plistlib.UID) else add(v) for v in art.values()],
                    }),
                    "m_scriptData": add({"script_code": add(
                        '$choice = BUTTON NAME "start"\n'
                        f'IF ($choice = "{literal}", BUTTON OPACITY 100, BUTTON OPACITY 0)\n'
                        f'IF ($choice = "{literal}", MOVE BUTTON FRONT, MOVE BUTTON BACK)'
                    )}),
                }))
        inner["$top"] = {
            "m_codeButtons": add({"NS.objects": items}),
            "m_codeButtonLinks": add({"NS.objects": []}),
        }
    if variant in ("dormant-lag", "unread-lead", "zero-lead", "window-lead", "join-row", "separate-row", "unknown-settings", "button-guards"):
        # Synthetic only. Include inherited, custom and explicit-zero lead,
        # a missing Lag switch and an active Lag with no resolved lead.
        items = []
        for i, (title, key, position) in enumerate([
            ("Passage", "u", 32), ("Advance", "i", 34), ("Instant", "k", 40),
            ("Unknown", "o", 31), ("Timed", "g", 5),
            ("Inside", "v", 9), ("Outside", "b", 11),
        ]):
            item = {
                "m_primaryName": add(title), "m_codeButtonType": int(i >= 5),
                "m_frame.cg": rect(10 + 150 * (i % 3), 10 + 52 * (i // 3), 140, 42),
                "m_hasCustomLeadTime": i in (1, 2), "m_customLeadTime": .5 if i == 1 else 0.,
                "m_hasLagTime": i == 4, "m_lagTime": 1., "m_lagTimeIsReactive": True,
                "m_hotkey": add({"m_keyEvent": add({
                    "NSKeys": add(key), "NSUnmodKeys": add(key),
                    "NSKeyCode": position, "NSModifierFlags": 0,
                })}),
                "m_scriptData": add({"script_code": add("")}),
            }
            if variant == "button-guards" and i != 6:
                item.update(m_hasCustomLeadTime=True, m_customLeadTime=0.,
                            m_blockDeactivateAll=i in (0,4), m_blockLabels=i == 1,
                            m_blockLabelsUnlessLastDown=i == 2, m_frameIsLocked=i in (0,5),
                            m_populateTimeline=i in (0,1,2), m_showLiveTranscription=False,
                            m_showLiveTranscriptionOnActivation=True)
                if i < 5:
                    item["m_primaryName"] = add("Guard " + title)
                if i == 3:
                    item.update(m_blockLabels=1, m_frameIsLocked="yes", m_populateTimeline=1)
            if variant == "window-lead" and i < 5:
                item["m_primaryName"] = add("Window " + title)
            if variant in ("join-row", "separate-row", "unknown-settings") and i < 5:
                item["m_primaryName"] = add(variant + " " + title)
                if i == 0:
                    item["m_scriptData"] = add({"script_code": add("SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)")})
            if variant == "zero-lead":
                # Five assigned Codes and two unassigned Labels, no custom
                # padding. The repeat switch and old duration remain stored.
                item.update(m_hasCustomLeadTime=False, m_customLeadTime=0., m_hasLagTime=False)
                if i >= 5:
                    del item["m_hotkey"]
            elif i == 3:
                del item["m_hasLagTime"]
            if i >= 5:
                item["m_secondaryName"] = add("Zone")
            items.append(add(item))
        inner["$top"] = {"m_codeButtons": add({"NS.objects": items}),
                         "m_codeButtonLinks": add({"NS.objects": []})}
        if variant == "unread-lead":
            inner["$top"]["m_defaultLeadTime"] = add("unclassified")
        elif variant in ("zero-lead", "window-lead"):
            inner["$top"]["m_defaultLeadTime"] = 0.0 if variant == "zero-lead" else 0.75
        if variant in ("join-row", "separate-row"):
            inner["$top"].update(m_defaultLeadTime=2.5,
                                 m_mergeInstancesDuringCoding=variant == "join-row",
                                 m_isReadOnly=variant == "join-row", m_windowOpacity=0.625,
                                 m_backgroundImageFillType=3 if variant == "join-row" else 1,
                                 m_linkVisibilityMode=1 if variant == "join-row" else 0,
                                 m_showIPadGuides=variant == "join-row")
        elif variant == "unknown-settings":
            inner["$top"].update(m_mergeInstancesDuringCoding=1,
                                 m_isReadOnly=add(True), m_windowOpacity="60%",
                                 m_backgroundImageFillType=add(3),
                                 m_linkVisibilityMode=1.0, m_showIPadGuides=0)
    if variant == "movie-observations":
        # Independently authored. Deliberately pair identical commands with
        # inconsistent type bytes. There is no numeric role oracle here.
        filtered = ('"Outside" AND NOT "Inside" AND NOT "Void" '
                    'WHERE GROUP = "Zone" AND ROW != "Advance"')
        report = 'SHOW COUNT ' + filtered + '\nSHOW ' + filtered
        choice = '(label "Outside" or label "Inside") where row = $row'
        pair = '$row = BUTTON NAME "source"\nSHOW COUNT '+choice+'\nSHOW '+choice
        conjunction = ('$side = "Outside"\n$play = "Inside"\n$pos = "Guard Passage"\n'
                       '$hits = $side AND $play WHERE ROW = $pos\nSHOW $hits\nSHOW COUNT $hits')
        items = []
        for i, (title, kind, action, source) in enumerate([
                ('Guard Passage', 2, 0, ''), ('Review choices', 3, 1, pair),
                ('Review both', 4, None, conjunction), ('No match', 3, 0, pair+'\nEXIT'),
                ('Flag', 2, False, ''), ('Indirect', 3, add(1), ''), ('Other', 99, 42, report),
                ('Total', 99, None, 'SHOW COUNT INSTANCES WHERE ROW = "Guard Passage"'),
                ('Tagged', 3, 1, '$line = "Guard Passage"\n$item = "Outside"\n'
                 '$result = COUNT $item WHERE ROW = $line\nSHOW $result'),
                ('Second total', 4, 0, '$row = "Guard Passage"\n'
                 '$hits = COUNT INSTANCES WHERE ROW = $row\nSHOW $hits')]):
            item = {
                "m_primaryName": add(title), "m_codeButtonType": kind,
                "m_frame.cg": rect(10 + 150 * (i % 3), 10 + 52 * (i // 3), 140, 42),
                "m_scriptData": add({"script_code": add(source), "script_regular_expression": False}),
            }
            if i == 0:
                item["m_identifier"] = add("source")
            if action is not None:
                item["m_actionType"] = action
            items.append(add(item))
        inner["$top"] = {"m_codeButtons": add({"NS.objects": items}),
                         "m_codeButtonLinks": add({"NS.objects": []})}
    if variant == "empty-oversize":
        first["m_primaryName"] = add("")
        first["m_frame.cg"] = rect(0, 9, 0, 2)
        second["m_frame.cg"] = rect(50000, 19, 20, 9)
    if variant == "negative-width":
        first["m_frame.cg"] = rect(0, 0, -7, 14)
    if observed_report:
        # A reduced original, not a saved working document. Keep a row, choices,
        # an ID-based filter, a paired video query, duration and series.
        top = inner["$top"]
        top.update(m_windowOpacity=1., m_linkVisibilityMode=0,
                   m_backgroundImageFillType=3, m_showIPadGuides=False)
        keep = []
        for ref in buttons["NS.objects"]:
            button = members[ref.data]
            title = members[button["m_primaryName"].data]
            identifier = members[button["m_identifier"].data] if "m_identifier" in button else ""
            if identifier not in ("option0", "option1", "option2", "dynamic_filter",
                                   "row_ref", "carry_ref", "tag_ref") and title not in (
                                       "Share", "Pass graph", "Review", "LastRow", "Against passes"):
                continue
            script = button.get("m_scriptData")
            source = members[script.data]["script_code"] if script else add("")
            button["m_scriptData"] = add({"script_regular_expression": False, "script_code": source})
            button["m_frame.cg"] = rect(len(keep)%3*182, len(keep)//3*60, 180, 55)
            keep.append(ref)
        for title, targets in (("Both sheets", '"Away.SCTimeline", "Home.SCTimeline"'),
                               ("All sheets", "ALL TIMELINES"),
                               ("Paired sheets", '"Away.SCTimeline", "Home.SCTimeline"')):
            expr = '$r = BUTTON NAME "row_ref"\nSHOW COUNT "Pass" FROM ' + targets + ' WHERE ROW = $r'
            if title == "Paired sheets":
                expr = ('$r=BUTTON NAME "row_ref"\n$tag=#"tag_ref"\n'
                        '$n=COUNT "Play":$tag FROM ' + targets + ' WHERE ROW=$r\nSHOW $n')
            keep.append(add({
                "m_codeButtonType": 0, "m_primaryName": add(title),
                "m_identifier": add("sheets" + str(len(keep))), "m_showTitle": True,
                "m_hasCustomLeadTime": False, "m_hasLagTime": False,
                "m_scriptData": add({"script_regular_expression": False, "script_code": add(expr)}),
                "m_frame.cg": rect(len(keep)%3*182, len(keep)//3*60, 180, 55),
            }))
        buttons["NS.objects"] = keep
        top["m_codeButtonLinks"] = add({"NS.objects": []})
    if comparison:
        # Keep equality controls. Emit different spellings only in our own
        # fixture scripts, before the inner archive is encoded.
        for member in members:
            if isinstance(member, dict) and "script_code" in member:
                n = member["script_code"].data
                source = members[n]
                members[n] = (source.replace("state = 1", "state != 0")
                              .replace("state = 0", "state < 1")
                              .replace("STATE = 1", "STATE > 0")
                              .replace("STATE=1", "STATE>0"))
    if versioned:
        # Synthetic generation metadata only. No binding from version to effect.
        version = {"push-pair": add("2.0"), "push-clock": 7}.get(variant, "1.0.1")
        inner["$top"]["m_documentVersion"] = version
        for ref in members[inner["$top"]["m_codeButtons"].data]["NS.objects"]:
            row = members[ref.data]
            if "m_scriptData" not in row:
                row["m_scriptData"] = add({})
            members[row["m_scriptData"].data]["script_regular_expression"] = False
    objects[slot] = plistlib.dumps(inner, fmt=plistlib.FMT_BINARY)
    if variant in ("zero-lead", "movie-observations") or (versioned and variant == "push-pair"):
        objects[slot] = zlib.compress(objects[slot])
    return base64.b64encode(plistlib.dumps(outer, fmt=plistlib.FMT_BINARY)).decode()


(FOLDER / "movie-observations.synthetic.b64").write_text(fixture("movie-observations") + "\n")
(FOLDER / "authoring.synthetic.b64").write_text(fixture("standard") + "\n")
(FOLDER / "appearance.synthetic.b64").write_text(fixture("appearance") + "\n")
(FOLDER / "appearance-keyed-font.synthetic.b64").write_text(fixture("appearance-keyed-font") + "\n")
(FOLDER.parent / "testing/native-frame-cases.json").write_text(
    json.dumps({kind: fixture(kind) for kind in ("empty-oversize", "negative-width", "overlap", "appearance-overlap")}, indent=2) + "\n"
)

(FOLDER / "label-recording.synthetic.b64").write_text(fixture("label-recording") + "\n")
(FOLDER / "expanded-recording.synthetic.b64").write_text(fixture("label-recording", expanded_keys=True) + "\n")
(FOLDER / "duplicate-recording.synthetic.b64").write_text(fixture("label-recording", expanded_keys=True, duplicate=True) + "\n")

(FOLDER / "unassigned-recording.synthetic.b64").write_text(fixture("label-recording", unassigned=True) + "\n")

for variant in ("dormant-lag", "unread-lead", "zero-lead", "window-lead", "join-row", "separate-row", "unknown-settings", "button-guards"):
    (FOLDER / (variant + ".synthetic.b64")).write_text(fixture(variant) + "\n")

(FOLDER / "timed-recording.synthetic.b64").write_text(fixture("label-recording", timed=True) + "\n")
(FOLDER / "reactive-recording.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True) + "\n")
(FOLDER / "script-fields.synthetic.b64").write_text(fixture("label-recording", scripted_fields=True) + "\n")

(FOLDER / "linked-reactive.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True, linked_key=True) + "\n")

(FOLDER / "ungrouped-reactive.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True, linked_key=True, ungrouped=True) + "\n")

(FOLDER / "resolved-titles.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True, linked_key=True, resolved_titles=True) + "\n")
(FOLDER / "state-text.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True, linked_key=True, state_text=True) + "\n")
(FOLDER / "comparison-state.synthetic.b64").write_text(fixture("label-recording", timed=True, reactive=True, linked_key=True, state_text=True, comparison=True) + "\n")
(FOLDER / "observed-report.synthetic.b64").write_text(fixture("label-recording", instance_counts=True, filters=True, observed_report=True) + "\n")
(FOLDER / "filter-labels.synthetic.b64").write_text(fixture("label-recording", instance_counts=True, filters=True) + "\n")
(FOLDER / "instance-count.synthetic.b64").write_text(fixture("label-recording", instance_counts=True) + "\n")
(FOLDER / "edit-guards.synthetic.b64").write_text(fixture("label-recording", batch_names="conditional") + "\n")
(FOLDER / "batch-names.synthetic.b64").write_text(fixture("label-recording", batch_names=True) + "\n")

for window in ("Play", "Review", "Joint", "Stats"):
    (FOLDER / (window + ".synthetic.b64")).write_text(fixture(window) + "\n")
(FOLDER / "document-output.synthetic.b64").write_text(fixture("document-output") + "\n")
(FOLDER / "guarded-flow.synthetic.b64").write_text(fixture("guarded-flow") + "\n")
(FOLDER / "push-handoff.synthetic.b64").write_text(fixture("push-handoff") + "\n")
(FOLDER / "push-switch.synthetic.b64").write_text(fixture("push-switch") + "\n")
(FOLDER / "push-name.synthetic.b64").write_text(fixture("push-name") + "\n")
(FOLDER / "push-fork.synthetic.b64").write_text(fixture("push-fork") + "\n")
(FOLDER / "push-clock.synthetic.b64").write_text(fixture("push-clock") + "\n")
for case in ("flagged-title", "mixed-flags", "empty-push", "empty-palette"):
    (FOLDER / (case + ".synthetic.b64")).write_text(fixture(case) + "\n")
(FOLDER / "writer-data.synthetic.b64").write_text(fixture("writer-data") + "\n")
(FOLDER / "zone-labels.synthetic.b64").write_text(fixture("zone-labels") + "\n")
(FOLDER / "period-labels.synthetic.b64").write_text(fixture("period-labels") + "\n")
(FOLDER / "writer-palette.synthetic.b64").write_text(fixture("writer-palette") + "\n")
(FOLDER / "writer-choice.synthetic.b64").write_text(fixture("writer-choice") + "\n")
(FOLDER / "writer-branches.synthetic.b64").write_text(fixture("writer-choice", conditional=True) + "\n")
(FOLDER / "writer-exit.synthetic.b64").write_text(fixture("writer-exit") + "\n")
(FOLDER / "writer-state.synthetic.b64").write_text(fixture("writer-state") + "\n")
(FOLDER / "push-timing.synthetic.b64").write_text(fixture("push-timing") + "\n")
(FOLDER / "push-group.synthetic.b64").write_text(fixture("push-group") + "\n")
(FOLDER / "push-pair.synthetic.b64").write_text(fixture("push-pair") + "\n")

(FOLDER / "label-fans.synthetic.b64").write_text(fixture("label-fans") + "\n")

# Nested archive metadata only. These class names and versions do not
# identify a commercial product. The same public diagram UIDs are replayed.
def profiled():
    outer = plistlib.loads(base64.b64decode(fixture("label-fans")))
    outer_objects = outer["$objects"]
    inner = plistlib.loads(outer_objects[2])
    objects = inner["$objects"]

    def descriptor(name):
        objects.append({"$classname": name, "$classes": [name, "NSObject"]})
        return plistlib.UID(len(objects) - 1)

    collection = descriptor("SyntheticList")
    for key, name in [("m_codeButtons", "SyntheticButton"), ("m_codeButtonLinks", "SyntheticLink")]:
        record = objects[inner["$top"][key].data]
        record["$class"] = collection
        cls = descriptor(name)
        for ref in record["NS.objects"]:
            objects[ref.data]["$class"] = cls
    outer_objects[2] = zlib.compress(plistlib.dumps(inner, fmt=plistlib.FMT_BINARY))
    return base64.b64encode(plistlib.dumps(outer, fmt=plistlib.FMT_BINARY)).decode()


(FOLDER / "archive-profile.synthetic.b64").write_text(profiled() + "\n")

for name in ("push-group", "push-pair", "push-clock", "writer-choice", "Play", "Stats"):
    (FOLDER / ("versioned-" + name + ".synthetic.b64")).write_text(fixture("versioned-" + name) + "\n")
(FOLDER / "versioned-writer-branches.synthetic.b64").write_text(
    fixture("versioned-writer-choice", conditional=True) + "\n"
)
