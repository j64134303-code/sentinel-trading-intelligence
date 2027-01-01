import {assessMarketOpportunity,type MarketOpportunityEvidence,type MarketTimingPolicy} from "./opportunity-window.ts";
import {assessTradeHorizon,type TradeHorizonEvidence,type TradeHorizonPolicy} from "./trade-horizon.ts";

export interface HorizonGuardedOpportunityInput {
 market:MarketOpportunityEvidence;
 marketPolicy:MarketTimingPolicy;
 horizon:TradeHorizonEvidence;
 horizonPolicy:TradeHorizonPolicy;
}
export interface HorizonGuardedOpportunityResult {
 verdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 marketVerdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 horizonVerdict:"ELIGIBLE_FOR_REVIEW"|"WAIT"|"BLOCK";
 reasons:string[];
 netEdgeBps:number|null;
 edgeToCostRatio:number|null;
 holdingPeriodSeconds:number;
 orderSubmitted:false;
}
export function assessMarketOpportunityForHorizon(input:HorizonGuardedOpportunityInput):HorizonGuardedOpportunityResult {
 const {market,horizon}=input;
 const identityMismatch=market.system!==horizon.system||market.symbol.trim().toUpperCase()!==horizon.symbol.trim().toUpperCase()||market.now!==horizon.now;
 if(identityMismatch) return {verdict:"BLOCK",marketVerdict:"BLOCK",horizonVerdict:"BLOCK",reasons:["Market and horizon evidence must identify the same system, symbol and assessment timestamp"],netEdgeBps:null,edgeToCostRatio:null,holdingPeriodSeconds:horizon.holdingPeriodSeconds,orderSubmitted:false};
 const h=assessTradeHorizon(horizon,input.horizonPolicy);
 const m=assessMarketOpportunity(market,input.marketPolicy);
 const verdict=h.verdict==="BLOCK"||m.verdict==="BLOCK"?"BLOCK":h.verdict==="WAIT"||m.verdict==="WAIT"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {verdict,marketVerdict:m.verdict,horizonVerdict:h.verdict,reasons:[...new Set([...m.reasons,...h.reasons])],netEdgeBps:m.netEdgeBps,edgeToCostRatio:m.edgeToCostRatio,holdingPeriodSeconds:h.holdingPeriodSeconds,orderSubmitted:false};
}

import {assessTimeframeContext,type TimeframeContextPolicy} from "./timeframe-context.ts";
import type {AlignmentResult,SupportedTimeframe} from "./multi-timeframe.ts";

export function assessContextualMarketOpportunity(
 input:HorizonGuardedOpportunityInput,
 alignment:AlignmentResult,
 executionTimeframe:SupportedTimeframe,
 contextPolicy:TimeframeContextPolicy
):HorizonGuardedOpportunityResult & {contextReady:boolean;contextReasons:string[]} {
 const base=assessMarketOpportunityForHorizon(input);
 const context=assessTimeframeContext(alignment,executionTimeframe,contextPolicy);
 const verdict=base.verdict==="BLOCK"?"BLOCK":base.verdict==="WAIT"||!context.readyForReview?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...context.reasons],contextReady:context.readyForReview,contextReasons:context.reasons,orderSubmitted:false};
}

import {assessSpecialistMarketEvidence,type EvidenceEnvelope,type SpecialistEvidencePolicy,type SpecialistMarketEvidence} from "./specialist-evidence.ts";
import type {AssetClass} from "./instruments.ts";

const assetClassForSystem:Partial<Record<HorizonGuardedOpportunityInput["market"]["system"],AssetClass>>={
 FOREX:"FOREX",CRYPTO:"CRYPTO",PRECIOUS_METALS:"PRECIOUS_METAL",ENERGY:"ENERGY",AGRICULTURE:"AGRICULTURE",
 SHARES_STOCKS:"INDIVIDUAL_STOCK",ETF:"ETF",INDEX:"INDEX",BONDS:"BOND",FUTURES:"FUTURE",OPTIONS:"OPTION"
};
export function assessSpecialistContextualOpportunity(
 input:HorizonGuardedOpportunityInput,
 alignment:AlignmentResult,
 executionTimeframe:SupportedTimeframe,
 contextPolicy:TimeframeContextPolicy,
 envelope:EvidenceEnvelope,
 specialistEvidence:SpecialistMarketEvidence,
 specialistPolicy:SpecialistEvidencePolicy
):HorizonGuardedOpportunityResult & {contextReady:boolean;specialistReady:boolean;specialistFindings:ReturnType<typeof assessSpecialistMarketEvidence>["findings"]} {
 const contextual=assessContextualMarketOpportunity(input,alignment,executionTimeframe,contextPolicy);
 const specialist=assessSpecialistMarketEvidence(envelope,specialistEvidence,specialistPolicy);
 const expected=assetClassForSystem[input.market.system];
 const identityValid=Boolean(expected&&expected===specialistEvidence.assetClass&&envelope.symbol.trim().toUpperCase()===input.market.symbol.trim().toUpperCase()&&envelope.now===input.market.now);
 const verdict=!identityValid?"BLOCK":contextual.verdict==="BLOCK"?"BLOCK":contextual.verdict==="WAIT"||!specialist.readyForAnalysis?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...contextual,verdict,reasons:[...contextual.reasons,...(!identityValid?["Specialist evidence asset class, symbol or timestamp does not match the opportunity"]:[]),...specialist.findings.map(x=>x.message)],specialistReady:identityValid&&specialist.readyForAnalysis,specialistFindings:specialist.findings,orderSubmitted:false};
}

 
import {assessMicrostructure,type MicrostructureSnapshot,type MicrostructurePolicy} from "./microstructure-intelligence.ts";

export function assessMicrostructureProtectedOpportunity(
 input:HorizonGuardedOpportunityInput,
 alignment:AlignmentResult,
 executionTimeframe:SupportedTimeframe,
 contextPolicy:TimeframeContextPolicy,
 envelope:EvidenceEnvelope,
 specialistEvidence:SpecialistMarketEvidence,
 specialistPolicy:SpecialistEvidencePolicy,
 microstructureSnapshot:MicrostructureSnapshot,
 microstructurePolicy:MicrostructurePolicy
):ReturnType<typeof assessSpecialistContextualOpportunity> & {microstructure:ReturnType<typeof assessMicrostructure>} {
 const base=assessSpecialistContextualOpportunity(input,alignment,executionTimeframe,contextPolicy,envelope,specialistEvidence,specialistPolicy);
 const microstructure=assessMicrostructure(microstructureSnapshot,microstructurePolicy);
 const verdict=base.verdict==="BLOCK"||microstructure.status==="BLOCK"?"BLOCK":base.verdict==="WAIT"?"WAIT":base.verdict==="ELIGIBLE_FOR_REVIEW"?"ELIGIBLE_FOR_REVIEW":"WAIT";
 return {...base,verdict,reasons:[...base.reasons,...microstructure.findings.map(x=>x.message)],microstructure,orderSubmitted:false};
}

import {assessMacroCrossMarket,type MacroCrossMarketEvidence,type MacroCrossMarketPolicy} from "./macro-cross-market.ts";

export function assessMacroGuardedOpportunity(
 base:Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted">,
 expectedSymbol:string,
 expectedAssetClass:string,
 evidence:MacroCrossMarketEvidence,
 policy:MacroCrossMarketPolicy
):Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted"> & {macro:ReturnType<typeof assessMacroCrossMarket>} {
 const macro=assessMacroCrossMarket(evidence,policy);
 const identityMatches=Boolean(evidence&&typeof evidence.symbol==="string"&&typeof expectedSymbol==="string"&&expectedSymbol.trim().toUpperCase()===evidence.symbol.trim().toUpperCase()&&expectedAssetClass===evidence.assetClass&&base.holdingPeriodSeconds===evidence.horizonSeconds);
 const verdict=!identityMatches||macro.status==="BLOCK"||base.verdict==="BLOCK"?"BLOCK":base.verdict==="WAIT"||macro.status==="CAUTION"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...(!identityMatches?["Macro evidence symbol, asset class or holding horizon does not match the guarded opportunity"]:[]),...macro.findings.map(x=>x.message)],macro,orderSubmitted:false};
}

import {assessEventIntelligence,type EventIntelligenceEvidence,type EventIntelligencePolicy} from "./event-intelligence.ts";

/** Adds event risk to the existing opportunity gates; event data can only veto or withhold review. */
export function assessEventProtectedOpportunity(
 base:Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted">,
 expectedSymbol:string,
 expectedAssetClass:string,
 evidence:EventIntelligenceEvidence,
 policy:EventIntelligencePolicy
):Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted"> & {eventIntelligence:ReturnType<typeof assessEventIntelligence>} {
 const eventIntelligence=assessEventIntelligence(evidence,policy);
 const identityMatches=Boolean(evidence&&typeof evidence.symbol==="string"&&typeof expectedSymbol==="string"&&expectedSymbol.trim().toUpperCase()===evidence.symbol.trim().toUpperCase()&&expectedAssetClass===evidence.assetClass&&base.holdingPeriodSeconds===evidence.horizonSeconds);
 const verdict=!identityMatches||eventIntelligence.status==="BLOCK"||base.verdict==="BLOCK"?"BLOCK":base.verdict==="WAIT"||eventIntelligence.status==="WAIT"||eventIntelligence.status==="CAUTION"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...(!identityMatches?["Event evidence symbol, asset class or holding horizon does not match the guarded opportunity"]:[]),...eventIntelligence.findings.map(x=>x.message)],eventIntelligence,orderSubmitted:false};
}

import type {EventReactionResult} from "./event-reaction-learning.ts";

/** Event-response research can withhold review, but can never create a directional instruction. */
export function assessEventReactionProtectedOpportunity(
 base:Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted">,
 expectedSymbol:string,
 expectedAssetClass:string,
 expectedCategory:string,
 expectedReactionWindowSeconds:number,
 expectedModelVersion:string,
 reaction:EventReactionResult
):Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted"> & {eventReaction:EventReactionResult} {
 const identityMatches=Boolean(reaction&&reaction.identity&&typeof expectedSymbol==="string"&&reaction.identity.symbol.toUpperCase()===expectedSymbol.trim().toUpperCase()&&reaction.identity.assetClass===expectedAssetClass&&reaction.identity.category===expectedCategory&&reaction.identity.horizonSeconds===base.holdingPeriodSeconds&&reaction.identity.reactionWindowSeconds===expectedReactionWindowSeconds&&reaction.identity.modelVersion===expectedModelVersion);
 const verdict=!identityMatches||reaction.status==="REJECTED"?"BLOCK":base.verdict==="BLOCK"?"BLOCK":base.verdict==="WAIT"||reaction.status!=="VALIDATED"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...(!identityMatches?["Event reaction evidence identity does not match the exact instrument, category, horizon, reaction window or model version"]:[]),...reaction.findings],eventReaction:reaction,orderSubmitted:false};
}


import type {EventReactionWalkForwardEvidence,EventReactionWalkForwardPolicy} from "./event-reaction-validation.ts";
import {assessEventReactionWalkForward} from "./event-reaction-validation.ts";

/** Rolling event research can only withhold an existing review; it never creates trade authority. */
export function assessWalkForwardEventProtectedOpportunity(
 base:Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted">,
 expectedSymbol:string,
 expectedAssetClass:string,
 expectedCategory:string,
 evidence:EventReactionWalkForwardEvidence,
 policy:EventReactionWalkForwardPolicy
):Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted"> & {eventWalkForward:ReturnType<typeof assessEventReactionWalkForward>} {
 const eventWalkForward=assessEventReactionWalkForward(evidence,policy);
 const identityMatches=Boolean(evidence&&typeof expectedSymbol==="string"&&evidence.symbol.toUpperCase()===expectedSymbol.trim().toUpperCase()&&evidence.assetClass===expectedAssetClass&&evidence.category===expectedCategory&&evidence.horizonSeconds===base.holdingPeriodSeconds);
 const verdict=!identityMatches||eventWalkForward.status==="REJECTED"?"BLOCK":base.verdict==="BLOCK"?"BLOCK":base.verdict==="WAIT"||eventWalkForward.status!=="ROBUST"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...(!identityMatches?["Rolling event research identity does not match the exact instrument, system, category or holding horizon"]:[]),...eventWalkForward.findings],eventWalkForward,orderSubmitted:false};
}


import {assessMarketDriverIntelligence,type DriverIntelligenceInput,type DriverIntelligencePolicy} from "./market-driver-intelligence.ts";

/**
 * Makes market-driver attribution a mandatory veto/review gate for an existing
 * opportunity. It cannot create a directional signal or order authority.
 * Holding-period bands are explicit; calibration must still match the exact
 * instrument, regime and model identity supplied to the driver engine.
 */
export function assessDriverProtectedOpportunity(
 base:Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted">,
 expectedSymbol:string,
 expectedAssetClass:string,
 expectedNow:number,
 evidence:DriverIntelligenceInput,
 policy:DriverIntelligencePolicy
):Pick<HorizonGuardedOpportunityResult,"verdict"|"reasons"|"holdingPeriodSeconds"|"orderSubmitted"> & {marketDrivers:ReturnType<typeof assessMarketDriverIntelligence>} {
 const seconds=base.holdingPeriodSeconds;
 const expectedHorizon=seconds<=600?"SECONDS_TO_MINUTES":seconds<=86_400?"INTRADAY":seconds<=30*86_400?"DAYS_TO_WEEKS":"MONTHS_TO_YEARS";
 const identityMatches=Boolean(evidence&&typeof expectedSymbol==="string"&&expectedSymbol.trim()&&
  evidence.symbol.trim().toUpperCase()===expectedSymbol.trim().toUpperCase()&&
  evidence.assetClass===expectedAssetClass&&evidence.now===expectedNow&&
  evidence.horizon===expectedHorizon);
 const marketDrivers=assessMarketDriverIntelligence(evidence,policy);
 const verdict=!identityMatches||marketDrivers.status==="BLOCK"||base.verdict==="BLOCK"?"BLOCK":
  base.verdict==="WAIT"||marketDrivers.status==="CAUTION"?"WAIT":"ELIGIBLE_FOR_REVIEW";
 return {...base,verdict,reasons:[...base.reasons,...(!identityMatches?["Market-driver evidence symbol, asset class or holding-period band does not match the opportunity"]:[]),...marketDrivers.findings.map(x=>x.message)],marketDrivers,orderSubmitted:false};
}
