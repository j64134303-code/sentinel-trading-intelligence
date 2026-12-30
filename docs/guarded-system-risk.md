# Governed specialist risk assessment

`assessWithApprovedSystemPolicy` is the preferred specialist risk entry point. It resolves exactly one approved policy for the requested system and current time, then passes the immutable snapshot into the specialist assessor. Missing, expired, invalid or ambiguous policy results in account halt; there is no generic fallback. The output records the policy version and approval reference used.

This is a pure application-layer guard. Production callers must make it the only path into the order gateway, and the durable policy store must enforce authorization and immutable history. It does not replace the global order safety gate or live broker reconciliation.
