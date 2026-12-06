# Node runtime

The candidate standard for this repository is Node 24.23.0, pinned in
`.nvmrc` and in the active cloud and field-gateway Dockerfiles. CI jobs using
`actions/setup-node` read `.nvmrc`; the production verification job checks the
running version and those Dockerfiles with `node scripts/check-node-runtime.mjs`.
The package manager remains pnpm 9.12.3, as specified in `package.json`.

Node 24 reaches end of life on 2028-04-30, compared with 2027-04-30 for
Node 22. Node 26 has longer support, but is not selected without compatibility
evidence for the existing dependency stack. Node 20 is out of support.
See the [Node release schedule](https://github.com/nodejs/Release/blob/main/schedule.json).
Historical Dockerfiles that are not referenced by the active cloud or field
builds are not changed by this migration.

To update a security patch, review the official release, update `.nvmrc` and
the three Dockerfiles together, run the runtime contract, dependency, API, web
and image tests, and record the results before release. Version tags are not
immutable image digests: record the resolved digests and preserve the
previously deployed images for rollback.

Apply the current release mandate and verify the migration set before
deployment. Image rollback restores the service version. Assess schema
compatibility separately, and apply the database restoration controls to any
operation that restores data. Android continuity is verified in the device
lifecycle.
