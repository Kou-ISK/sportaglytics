# 0090 Team-neutral package creation and analysis

## Status

Proposed

## Date

2026-12-08

## Context

Hudl's [video package creation](https://support.hudl.com/s/article/import-a-video-file-sportscode?language=en_US) uses a title and destination. Teams are not prerequisites. A [Hudl authored template](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) illustrates that reference-based names and groups belong to the user's Code Window. In SporTagLytics the creation form required two names, and downstream analysis treated the first word of each row as a team.

## Decision

New video packages and imported copies do not ask for or invent team names. Do not migrate, rename or remove existing team metadata, row names or labels. Existing legacy implementations may read saved team names. Match known complete team prefixes rather than guessing a team, including in exports. Unassigned codes retain their complete names and remain in overall counts; no side is credited with the unassigned possession. Use code/label buttons and the existing supported same-window scripts for optional template-specific naming, without injecting predefined teams, buttons, scripts or group conventions.

## Consequences

This is not a new file format or a general Sportscode script runtime. A useful release proves local create, record, save/reopen, analysis and CSV without teams; it also proves a named legacy package and a user-authored naming script remain usable. Include overlapping multiword names and unmatched possession in the fixtures.
