# Durable equipment review

Implementation complete locally; deployment and first data import pending.

The `records` table now supports two additional logical areas:

- `equipment/<id>`: name, configuration, construction rules, reference options (source and image URLs), selected option, approval status, notes, revision, update author/time.
- `exercise-equipment/<pose-asset-id>`: exercise name, equipment IDs shared by both pose phases, draft/reviewed mapping status, coverage flags, revision, update author/time.

`history` stores before/after records for recovery. Equipment writes share the library revision and atomic write guard so concurrent updates return conflicts rather than overwriting approvals. No schema migration or new physical table is required.

`/equipment` is the durable approval board. It reads server state on every open; no browser-local approval store is used. Reviewer can select/unapprove and leave equipment notes, Editor can review tags, Admin can import. `/api/equipment` provides the data contract. MCP exposes `read_equipment_library`, `review_equipment_reference`, and `save_exercise_equipment` through both authenticated connector routes.

The local import artifact is `../output/equipment-library-import.json`, prepared from the known handoff snapshots: 42 groups, 457 draft mappings, 15 confirmed approvals. Import in the board's Admin panel; 25-record batches add missing records only. Equipment records must be imported before mappings. Reimport preserves all existing records, so it is safe to resume an interrupted import. Do not infer additional approvals from filenames or image timestamps.

261 mappings have proposed reference IDs. The other 196 require classification or explicit bodyweight-only review. All mappings start as drafts. Existing recipe IDs and saved generation prompts are untouched. The generation pipeline still uses its existing recipe/reference system; wiring the new approved references into generation requires a separate explicit implementation and verified image imports.

Reference photos currently remain source URLs in these records. R2 image ingestion is not implemented by this change; do not claim files were uploaded. The existing R2 store is available for a later import. The pending squat-bench replacement and missing reference coverage must be resolved during review rather than marking the old squat-box photo approved.

Tests: `node scripts/test-equipment.mjs` uses SQLite transactions and verifies persistence, revision conflicts, permissions, reimport safety and audit history.
