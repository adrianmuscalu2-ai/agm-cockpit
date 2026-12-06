# Restore gate: archive coverage blocked

The restore gate deliberately blocks every restore before importing the dump.
The standalone suppression runner also fails closed. Neither an empty restored
archive nor an empty account suppression ledger proves that later deletions
cannot be replayed by a client.

The account ledger records account-level actions, not individual archive or
calendar deletions and revocations. Archive deletion markers live in the same
database being restored; an older dump can therefore predate them. The Gmail
replay snapshot covers Gmail markers only. No independently durable,
authenticated and complete archive tombstone snapshot or continuous coverage
is established by these mechanisms.

Removing this block requires, at minimum, independently verified coverage of
archive deletes and revocations for the specific backup through the cutover,
including tenant, owner, record identity and applicable action; a consistent
backup/snapshot boundary and a protected continuation through cutover; and
transactional replay and postcondition checks, including stale-client replay.
The authorized data-rights records custodian must establish the scope and
completeness of historical sources. Missing, stale, conflicting or
unauthenticated evidence must fail closed. An authenticated snapshot alone is
not proof that its contents are complete.

The existing ledger, Gmail, legal-hold, isolation and other restore checks
remain mandatory. This temporary block does not enable retention and is not a
claim that a restore or historical reconstruction has succeeded.
