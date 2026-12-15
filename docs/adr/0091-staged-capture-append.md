# 0091 Staged capture append

## Status

Proposed

## Date

2026-12-15

## Context

[Append to Capture](https://support.hudl.com/s/article/append-to-capture-sportscode?language=en_US) describes choosing an existing package and adding a new recording at its end. In SporTagLytics a fresh capture creates a timeline and publishes its own growing list of fragments. Running that writer against an existing package would risk replacing previous clips. An open document can also have pending changes.

## Decision

Keep the target closed. The main process obtains the path from the operator's selection and checks that it is a writable, completed, single-angle SporTagLytics recording with local media. Stage the new single input separately. Revalidate the target and the new fragments at finalization. Reject incompatible streams, ambiguous paths, changes to the target and combined timelines beyond the normal limits.

Publish the extended media list by replacing the configuration atomically after the new fragments are in place under fresh paths. Retain the package identity, angle identity, old clip records and settings. Never write the old fragments or the timeline. Place the first new fragment at the old end. The time the operator spent between sessions adds no artificial gap in this implementation.

## Consequences

The existing package remains usable if recording or publication fails. Unreferenced files can remain after an interruption. Atomic configuration publication does not guarantee power-loss durability or serialize unrelated external writers. The operator must close the old package before appending. Imported originals, multiple angles, reconnecting a feed during capture and the precise clock of another product are outside this operation.
