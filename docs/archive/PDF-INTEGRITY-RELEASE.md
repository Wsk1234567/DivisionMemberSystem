# PDF / Drive / Firestore integrity release

This release is prepared locally. Do not push or deploy without the Owner's instruction.

## Behaviour

- New browser upload requests carry an `operationId`. Exact retries in the same signed-in page reuse it. The server scopes receipts by actor, action and target; changed content with the same ID is rejected. Receipts live in private `fileOperations` and are committed with the attachment. Successful retries return the current authorized projection without creating another file. There is no automatic upload retry.
- Signed form uploads optionally carry `provenance`: application version, member number, division and SHA-256 template hashes. The server verifies the version, current member number and current private templates, then stores the application snapshot, template hashes and uploaded PDF hash on the private attachment.
- Browser-generated Duty PDFs carry `dutySource` with member, year and report hash. The server recalculates the report before accepting it and records that exact report and PDF hash. Duty PDFs use a vector layout, not a private PDF template.
- Older clients remain compatible without these new optional fields. Old attachments are labelled as source information not recorded; no historical provenance is fabricated. Manual uploads have a content hash but no claim of a verified generation source.
- Ready and Approved service transitions are Owner-only. Ready, Submitted and Approved check required active per-application or combined batch attachments once at the action, including trash, actual readability and any recorded content hash. Failure leaves state unchanged. There is no periodic Drive scan.
- Cleanup re-reads canonical state and only trashes newly created files proven unlinked. Read-back failures retain files. Old Duty proofs are no longer automatically trashed on replacement; historical/orphan cleanup requires separate approval.

## Deployment order

1. Keep the previous deployment version and commit identifier for rollback. Do not modify script properties or run initialization.
2. Build with `npm run build`. Update the existing Admin Apps Script with the generated Admin package, including `Code.gs` (contains ServiceApplications and DutyRecords), `Domain.gs`, and `Admin.html`. Deploy a new version of the existing deployment; preserve its URL, execution identity and access settings. No new scopes are needed beyond the existing Drive permissions.
3. Verify a fictional test application using authorized staff: upload, retry the same operation, generate signed forms and Duty PDF, then Owner review. Never trash a real document as a test.
4. Only after the backend is current, publish the frontend through the existing GitHub Pages workflow. No Firestore rules, billing, Cloudflare bindings, public backend or existing real files need changing.
5. Confirm normal downloads, source labels, retained form inputs on error and Owner approval. Close old tabs and open the new frontend. Observe existing execution/error logs; do not log upload bytes, snapshots, tokens or private IDs.

## Rollback

Restore the prior frontend commit first, then select the previous version on the same Admin deployment if necessary. Leave Firestore records and Drive files in place: hashes, provenance and operation receipts are additive private data. Do not restore an older database backup or delete newly committed files. Old backend versions do not provide the new integrity protections, so pause uploads/approvals if reverting them.

## Limits

Drive and Firestore are not one distributed transaction. A process killed before its failure handler may leave an unlinked file; this release favours preservation over unsafe deletion. External Drive edits after a successful check are still possible. Provenance records sources and fingerprints but does not prove the browser rendered the PDF honestly. Idempotency IDs are page-session scoped unless explicitly supplied by a caller; a new page is not a guaranteed replay of an old upload. No scheduled orphan sweeper, quota-heavy background verification or paid service is introduced.

API reference used for the file checks and digests: [Drive File](https://developers.google.com/apps-script/reference/drive/file), [Utilities](https://developers.google.com/apps-script/reference/utilities/utilities).
