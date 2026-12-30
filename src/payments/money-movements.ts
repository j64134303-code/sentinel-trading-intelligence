export type PaymentRail = "MPESA" | "BANK";
export type MoneyDirection = "DEPOSIT" | "WITHDRAWAL";
export type MoneyStatus = "CREATED" | "AWAITING_PROVIDER" | "PROVIDER_CONFIRMED" | "RECONCILED" | "REJECTED" | "FAILED" | "REVERSED";
export interface MoneyIntent {
  id: string;
  userId: string;
  direction: MoneyDirection;
  rail: PaymentRail;
  currency: "KES";
  amountMinor: number;
  idempotencyKey: string;
  beneficiaryReference: string;
  status: MoneyStatus;
  providerReference?: string;
  createdAt: number;
  updatedAt: number;
}
export interface MoneyPolicy {
  minimumAmountMinor: number;
  maximumAmountMinor: number;
  requireVerifiedBeneficiary: boolean;
  requireProviderConfirmation: boolean;
  requireExternalReconciliation: boolean;
}
export const DEFAULT_MONEY_POLICY: MoneyPolicy = {
  minimumAmountMinor: 1_000,
  maximumAmountMinor: 25_000_000,
  requireVerifiedBeneficiary: true,
  requireProviderConfirmation: true,
  requireExternalReconciliation: true
};
export interface CreateMoneyIntentInput {
  id: string;
  userId: string;
  direction: MoneyDirection;
  rail: PaymentRail;
  currency: string;
  amountMinor: number;
  idempotencyKey: string;
  beneficiaryReference: string;
  beneficiaryVerified: boolean;
  now: number;
}
export function createMoneyIntent(input: CreateMoneyIntentInput, policy: MoneyPolicy = DEFAULT_MONEY_POLICY): MoneyIntent {
  if (!input.id.trim() || !input.userId.trim() || !input.idempotencyKey.trim()) throw new Error("Intent, user and idempotency identifiers are required");
  if (input.currency !== "KES") throw new Error("Only KES is enabled in this initial Kenya payment workflow");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < policy.minimumAmountMinor || input.amountMinor > policy.maximumAmountMinor) throw new Error("Amount is outside configured limits");
  if (!Number.isFinite(input.now) || input.now <= 0) throw new Error("Creation timestamp is invalid");
  if (!input.beneficiaryReference.trim()) throw new Error("A verified destination or funding reference is required");
  if (policy.requireVerifiedBeneficiary && !input.beneficiaryVerified) throw new Error("Beneficiary must be verified before creating a money movement");
  return { id: input.id, userId: input.userId, direction: input.direction, rail: input.rail, currency: "KES", amountMinor: input.amountMinor, idempotencyKey: input.idempotencyKey, beneficiaryReference: input.beneficiaryReference, status: "CREATED", createdAt: input.now, updatedAt: input.now };
}
/** Provider callbacks must be authenticated by the adapter and checked against the original intent before this function is called. */
export function confirmProviderPayment(intent: MoneyIntent, proof: { authenticated: boolean; intentId: string; amountMinor: number; currency: string; providerReference: string; now: number }): MoneyIntent {
  if (!proof.authenticated) throw new Error("Unauthenticated provider callback");
  if (intent.status !== "CREATED" && intent.status !== "AWAITING_PROVIDER") throw new Error("Intent is not awaiting provider confirmation");
  if (proof.intentId !== intent.id || proof.amountMinor !== intent.amountMinor || proof.currency !== intent.currency || !proof.providerReference.trim()) throw new Error("Provider confirmation does not match the original intent");
  if (!Number.isFinite(proof.now) || proof.now < intent.createdAt) throw new Error("Provider confirmation timestamp is invalid");
  return { ...intent, status: "PROVIDER_CONFIRMED", providerReference: proof.providerReference, updatedAt: proof.now };
}
/** Funds are not shown as available until an independent broker/bank/PSP reconciliation confirms settlement. */
export function reconcileMoneyMovement(intent: MoneyIntent, proof: { reconciled: boolean; intentId: string; providerReference: string; amountMinor: number; now: number }): MoneyIntent {
  if (intent.status !== "PROVIDER_CONFIRMED") throw new Error("Only provider-confirmed movements can be reconciled");
  if (!proof.reconciled || proof.intentId !== intent.id || proof.providerReference !== intent.providerReference || proof.amountMinor !== intent.amountMinor) throw new Error("External reconciliation does not match the confirmed movement");
  if (!Number.isFinite(proof.now) || proof.now < intent.updatedAt) throw new Error("Reconciliation timestamp is invalid");
  return { ...intent, status: "RECONCILED", updatedAt: proof.now };
}
export function isMoneyAvailableToTrading(intent: MoneyIntent): boolean {
  return intent.status === "RECONCILED";
}
