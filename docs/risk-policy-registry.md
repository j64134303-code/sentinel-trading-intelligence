# Approved system-specific risk policy registry

Every trading system must resolve exactly one currently effective approved policy for its own system. There is no fallback to Forex or a generic default. Missing, expired, malformed or overlapping active policies fail closed.

Records require a version, effective/expiry window, approving authority and approval reference. Policy values are runtime validated and the selected policy snapshot is shallow-copied and frozen before use. Strategy candidates cannot supply or relax these limits.

This module is a pure resolver/validator. It is not yet a durable policy store, cryptographic signature verifier, access-control service or approval workflow. Production must store immutable versions in durable protected storage, enforce role-based approval, verify signed configuration provenance, audit every change, and prevent strategy processes from writing policy. A strategy cannot be allowed to change account or system risk limits.
