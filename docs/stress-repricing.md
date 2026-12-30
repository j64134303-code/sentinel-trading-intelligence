# Instrument-specific stress repricing

The portfolio stress layer validates and aggregates marks returned by specialist asset-class pricing adapters. It intentionally does not apply one universal percentage shock formula to every instrument: option convexity/volatility, bond duration/convexity, futures contract terms, FX conversion, crypto venue/liquidity conditions and cash-equity corporate actions require different valuation logic.

Each scenario carries a fingerprint for its complete point-in-time shock inputs. Each position/scenario pair must have exactly one fresh specialist repricing with a model identity/version, matching instrument and scenario, account-currency base and stressed values, and a SHA-256-shaped evidence-bundle hash. The base mark must remain within the configured tolerance of the reconciled portfolio notional. Missing or inconsistent marks block the complete assessment.

Losses are calculated as positive base-minus-stressed value and summed without offsetting gains or assumed diversification. Results include scenario, asset-class and position losses. The module only validates/aggregates adapter outputs; a hash-shaped field and model identity are not proof that an adapter is correct or that its evidence is authentic. Production still requires independently validated pricing adapters per product, signed/provenance-checked inputs, point-in-time market data, independent price verification, model validation, and stress calibration.

A CLEAR result is not a trade instruction and does not enable execution.
