import { assessQuoteConsensus, type RawQuote, type QuotePolicy } from "../market/market-data.ts";
import { AuthenticatedMarketFeedIntake, type AuthenticatedMarketMessage, type FeedAuthenticator } from "../market/authenticated-feed.ts";
import { simulatePaperIOC, type PaperBookSnapshot, type PaperExecutionPolicy, type PaperExecutionResult, type PaperIOCOrder } from "./paper-execution.ts";

export interface PaperJournal {
  /** Must atomically enforce unique orderId and persist the complete result. */
  record(orderId: string, result: PaperExecutionResult): Promise<"RECORDED" | "DUPLICATE">;
}
export interface PaperTradingPolicy {
  quotePolicy: QuotePolicy;
  executionPolicy: PaperExecutionPolicy;
  maxBookQuoteDeviationBps: number;
}
export type PaperTradingDecision =
 | { status: "REJECTED"; reasons: string[]; execution: null; journal: "NOT_WRITTEN" }
 | { status: "EXECUTED" | "NO_FILL" | "PARTIAL_FILL" | "DUPLICATE"; reasons: string[]; execution: PaperExecutionResult; journal: "RECORDED" | "DUPLICATE" };
function canonicalBook(b: PaperBookSnapshot): string {
 return JSON.stringify({snapshotId:b.snapshotId,providerId:b.providerId,providerGroup:b.providerGroup,symbol:b.symbol,
  eventAt:b.eventAt,receivedAt:b.receivedAt,sequence:b.sequence,bids:b.bids,asks:b.asks});
}
/**
 * End-to-end authenticated paper decision boundary. Every quote is authenticated
 * by the registered feed intake; the depth book is independently signed and
 * must reconcile to the same provider's authenticated top-of-book quote.
 */
export class SentinelPaperTradingService {
 private readonly intake: AuthenticatedMarketFeedIntake;
 private readonly authenticator: FeedAuthenticator;
 private readonly journal: PaperJournal;
 private readonly policy: PaperTradingPolicy;
 constructor(intake: AuthenticatedMarketFeedIntake, authenticator: FeedAuthenticator, journal: PaperJournal, policy: PaperTradingPolicy) {
  if (!Number.isFinite(policy.maxBookQuoteDeviationBps) || policy.maxBookQuoteDeviationBps < 0 ||
      policy.maxBookQuoteDeviationBps > 100) throw new Error("Invalid paper trading policy");
  this.intake=intake; this.authenticator=authenticator; this.journal=journal; this.policy=policy;
 }
 currentServerTime():number{return this.intake.currentServerTime();}
 async evaluate(order: PaperIOCOrder, messages: AuthenticatedMarketMessage[], book: PaperBookSnapshot): Promise<PaperTradingDecision> {
  const now=this.intake.currentServerTime();
  const reject=(...reasons:string[]):PaperTradingDecision=>({status:"REJECTED",reasons,execution:null,journal:"NOT_WRITTEN"});
  if (!order || !Array.isArray(messages) || messages.length < this.policy.quotePolicy.minimumIndependentGroups || !book)
   return reject("Order, authenticated independent quotes or depth snapshot are missing");
  const accepted=[];
  for (const message of messages) {
   const intake=await this.intake.ingest(message);
   if (intake.status!=="ACCEPTED") return reject("A market provider quote was not accepted", intake.reason);
   accepted.push(intake.quote);
  }
  const raw:RawQuote[]=accepted.map(q=>({providerId:q.providerId,providerGroup:q.providerGroup,symbol:q.symbol,bid:q.bid,ask:q.ask,eventAt:q.eventAt,receivedAt:q.receivedAt,sequence:q.sequence}));
  const consensus=assessQuoteConsensus(raw,order.symbol,now,this.policy.quotePolicy);
  if (!consensus.safe || !consensus.consensusMid) return reject("Independent quote consensus failed",...consensus.reasons);
  const bookQuote=accepted.find(q=>q.providerId===book.providerId);
  if (!bookQuote || bookQuote.providerGroup!==book.providerGroup) return reject("Depth book provider is not one of the authenticated independent quote sources");
  if (book.sequence!==bookQuote.sequence || book.eventAt!==bookQuote.eventAt || book.receivedAt!==bookQuote.receivedAt)
   return reject("Depth book identity or chronology does not match authenticated provider observation");
  const canonical=canonicalBook(book);
  let signed=false;
  try { signed=await this.authenticator.verify({providerId:book.providerId,authMode:"SIGNED_MESSAGE",canonicalPayload:canonical,proof:book.authenticationProof}); }
  catch { return reject("Depth book signature verification failed"); }
  if (!signed) return reject("Depth book signature verification failed");
  const topBid=book.bids[0]?.price, topAsk=book.asks[0]?.price;
  if (!Number.isFinite(topBid) || !Number.isFinite(topAsk)) return reject("Signed depth book has no valid top-of-book levels");
  const deviation=Math.max(Math.abs(topBid-bookQuote.bid)/bookQuote.mid*10_000,Math.abs(topAsk-bookQuote.ask)/bookQuote.mid*10_000);
  if (!Number.isFinite(deviation) || deviation>this.policy.maxBookQuoteDeviationBps)
   return reject("Signed depth book does not reconcile with authenticated quote");
  if (book.receivedAt>order.submittedAt) return reject("Depth snapshot arrived after order submission; look-ahead rejected");
  const execution=simulatePaperIOC(order,book,this.policy.executionPolicy,now);
  if (execution.status==="REJECTED") return {status:"REJECTED",reasons:execution.reasons,execution:null,journal:"NOT_WRITTEN"};
  let journalResult:"RECORDED"|"DUPLICATE";
  try { journalResult=await this.journal.record(order.orderId,execution); }
  catch { return reject("Paper execution journal unavailable; result was not confirmed durable"); }
  if (journalResult==="DUPLICATE") return {status:"DUPLICATE",reasons:["Order ID already exists in the paper journal"],execution,journal:"DUPLICATE"};
  return {status:execution.status==="NO_FILL"?"NO_FILL":execution.status==="PARTIAL_FILL"?"PARTIAL_FILL":"EXECUTED",
   reasons:[...consensus.reasons,...execution.reasons],execution,journal:"RECORDED"};
 }
}
