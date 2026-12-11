# No public event model selected

2026-10-18: No event model has completed the public distribution review and target qualification recorded by this repository. The initial catalog is intentionally empty and does not identify, approve, copy or publish any private pack.

Version 0.17.12 was published without an additional event model. This selection-policy foundation is a separate follow-up; it does not modify that release tag or its workflow inputs. Future application versions must review their catalog and update the explicit lock rather than inheriting a floating model reference.

The future selection and packaging work is tracked in https://github.com/Kou-ISK/sportaglytics/issues/243 and docs/event-model-release-policy.md. This note is a no-model decision, not model-distribution permission or accuracy evidence.

For the proposed 0.36.1 application, the public catalog has zero candidates for darwin-arm64, darwin-x64 and win32-x64. The selection remains none. The Mac and Windows payload checks still exclude event packs and GGUF weights and verify the separate pinned Paint detector. Recheck the final installer bytes for this version during distribution verification.
