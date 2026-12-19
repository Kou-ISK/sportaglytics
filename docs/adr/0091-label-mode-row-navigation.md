# 0091 Label mode row navigation

## Status

Proposed

## Date

2026-12-19

## Context

[Hudl Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US) describes selecting one or more row headers, stepping to instances from the playhead, and applying labels with a button or its assigned key. [0064](0064-scoped-tab-action-navigation.md) covers navigation within a selected instance's row.

## Decision

Add an exception to 0064 for a row set selected explicitly in Label mode. The package owner resolves the row IDs on its editable timeline and supplies both windows with a session and an opaque step token. The owner checks the document generation, selection and token before setting one selection and seeking. Do not accept seek times or target item IDs from a step request. Reject missing or ambiguous rows and ambiguous instance IDs. Leave the label application and removal paths unchanged.

The first forward step uses the first start at or after the playhead. The reverse step uses the last start at or before it. Then use chronological order, with timeline row order and stable instance order for ties. Stop at either end. These boundary choices and the explicit step buttons are local decisions.

## Consequences

After the first step only the instance is selected for editing. The row set remains transient. Escape in the timeline, manual instance selection, closing the panel or leaving Label ends this route. Code mode batch controls and ordinary same-row navigation keep their existing scopes. No new package or Code Window fields are persisted.

The Electron regression opens a synthetic native archive, traverses interleaved rows from both windows, checks playback position and labels, and compares the complete timeline after cold reopen and the untouched source bytes. Physical IME and commercial-app comparison require separate evidence.
