import test from "node:test";
import assert from "node:assert/strict";
import {assessSystemRisk,type SystemRiskPolicy,type SystemRiskEvidence} from "../src/risk/system-risk.ts";
import {InMemoryRiskControlStore,recordRiskControl,mayOpenNewExposure} from "../src/platform/risk-control-state.ts";
const p:SystemRiskPolicy={maxSingleExposurePct:10,maxDailyLossPct:3,maxDrawdownPct:8,maxConsecutiveLosses:3,maxLeverage:5,maxSpreadPct:0.2,maxSlippagePct:0.15,minLiquidityScore:60,maxEventRiskScore:70,maxFundingRatePct:0.1,minLiquidationBufferPct:20,minPayoutRatio:0.7,minExpirySeconds:60,maxStakePct:1,maxCorrelationExposurePct:15};
const now=1_800_000_000_000;
const base:SystemRiskEvidence={observedAt:now,now,exposurePct:2,dailyLossPct:0.5,drawdownPct:1,consecutiveLosses:0,leverage:2,spreadPct:0.02,slippagePct:0.01,liquidityScore:90,eventRiskScore:10};
test("Forex uses session, macro blackout, rollover and margin evidence",()=>{const r=assessSystemRisk("FOREX",{...base,forex:{sessionOpen:true,macroBlackout:false,weekendGapRisk:false,rolloverCostKnown:true,marginLevelPct:500}},p);assert.equal(r.status,"CLEAR");assert.equal(assessSystemRisk("FOREX",base,p).status,"PAUSE_SYSTEM");});
test("Binary options require provider, jurisdiction, expiry, payout and independent price evidence",()=>{const e={...base,binary:{providerAuthorised:true,jurisdictionPermitted:true,payoutRatio:0.8,expirySeconds:120,maxLossKnown:true,priceFeedIndependent:true}};assert.equal(assessSystemRisk("BINARY_OPTIONS",e,p).status,"CLEAR");assert.equal(assessSystemRisk("BINARY_OPTIONS",{...e,binary:{...e.binary,payoutRatio:0.4}},p).status,"PAUSE_SYSTEM");});
test("Betting requires verified lawful operator, event, odds and bounded stake",()=>{const e={...base,betting:{operatorAuthorised:true,jurisdictionPermitted:true,eventVerified:true,oddsVerified:true,marketSuspended:false,stakePct:0.5,eventIntegrityScore:90}};assert.equal(assessSystemRisk("SPORTS_BETTING",e,p).status,"CLEAR");assert.equal(assessSystemRisk("SPORTS_BETTING",{...e,betting:{...e.betting,marketSuspended:true}},p).status,"PAUSE_SYSTEM");});
test("Crypto has venue, withdrawals, funding, custody and liquidation checks",()=>{const e={...base,crypto:{venueHealthy:true,withdrawalsHealthy:true,fundingRatePct:0.02,liquidationBufferPct:35,custodyRiskScore:10,contractRiskVerified:true}};assert.equal(assessSystemRisk("CRYPTO",e,p).status,"CLEAR");assert.equal(assessSystemRisk("CRYPTO",{...e,crypto:{...e.crypto,withdrawalsHealthy:false}},p).status,"PAUSE_SYSTEM");});
test("Stocks stop on trading halt, stale corporate actions or earnings blackout",()=>{const e={...base,stocks:{venueOpen:true,tradingHalted:false,corporateActionsCurrent:true,earningsBlackout:false,borrowVerified:true}};assert.equal(assessSystemRisk("SHARES_STOCKS",e,p).status,"CLEAR");assert.equal(assessSystemRisk("SHARES_STOCKS",{...e,stocks:{...e.stocks,tradingHalted:true}},p).status,"PAUSE_SYSTEM");});
test("account loss and stale evidence halt the whole account",()=>{assert.equal(assessSystemRisk("FOREX",{...base,dailyLossPct:3,forex:{sessionOpen:true,macroBlackout:false,weekendGapRisk:false,rolloverCostKnown:true,marginLevelPct:500}},p).status,"HALT_ACCOUNT");assert.equal(assessSystemRisk("CRYPTO",{...base,observedAt:now-31_000},p).status,"HALT_ACCOUNT");});
test("shared control state persists pauses and quarantines in reference store",async()=>{const s=new InMemoryRiskControlStore();await recordRiskControl(s,{type:"PAUSE_SYSTEM",system:"FOREX",reason:"spread shock",at:now,actor:"risk-engine"});await recordRiskControl(s,{type:"QUARANTINE_STRATEGY",strategyId:"fx-1",reason:"repeated losses",at:now,actor:"risk-engine"});const state=await s.load();assert.equal(mayOpenNewExposure(state,"FOREX","fx-1"),false);assert.equal(mayOpenNewExposure(state,"CRYPTO","crypto-1"),true);});
test("global halt blocks all systems and cannot be cleared without approval",async()=>{const s=new InMemoryRiskControlStore();await recordRiskControl(s,{type:"GLOBAL_HALT",reason:"unknown broker exposure",at:now,actor:"risk-engine"});assert.equal(mayOpenNewExposure(await s.load(),"CRYPTO","btc-1"),false);await assert.rejects(()=>recordRiskControl(s,{type:"CLEAR_GLOBAL_HALT",at:now,actor:"operator",approvalId:""}));});

test("Bitcoin requires its own issuance, network, miner-flow, basis and concentration evidence",()=>{
 const e={...base,assetSymbol:"BTC-USD",crypto:{venueHealthy:true,withdrawalsHealthy:true,fundingRatePct:0.02,liquidationBufferPct:35,custodyRiskScore:10,contractRiskVerified:true}};
 assert.equal(assessSystemRisk("CRYPTO",e,p).status,"PAUSE_SYSTEM");
 const complete={...e,bitcoin:{issuanceAndHalvingDataCurrent:true,networkHealthScore:90,hashrateTrendHealthy:true,minerFlowRiskScore:10,spotPerpBasisPct:0.02,exchangeConcentrationPct:10}};
 assert.equal(assessSystemRisk("CRYPTO",complete,p).status,"CLEAR");
 assert.equal(assessSystemRisk("CRYPTO",{...complete,bitcoin:{...complete.bitcoin,exchangeConcentrationPct:90}},p).status,"PAUSE_SYSTEM");
});
test("missing specialist evidence is reported explicitly",()=>{
 const r=assessSystemRisk("FOREX",base,p);
 assert.equal(r.status,"PAUSE_SYSTEM");
 assert.ok(r.requiredEvidence.includes("forex specialist evidence object"));
});


const commonStocks={venueOpen:true,tradingHalted:false,corporateActionsCurrent:true,earningsBlackout:false,borrowVerified:true};
test("ETF risk requires NAV, tracking, holdings, creation/redemption and underlying liquidity",()=>{
 const etf={...base,etf:{venueOpen:true,tradingHalted:false,navPremiumDiscountPct:0.1,trackingDifferencePct:0.1,holdingsCurrent:true,creationRedemptionHealthy:true,underlyingLiquidityScore:90}};
 assert.equal(assessSystemRisk("ETF",etf,p).status,"CLEAR");
 assert.equal(assessSystemRisk("ETF",{...etf,etf:{...etf.etf,creationRedemptionHealthy:false}},p).status,"PAUSE_SYSTEM");
 assert.ok(assessSystemRisk("ETF",base,p).requiredEvidence.includes("etf specialist evidence object"));
});
test("index risk requires breadth, concentration and cash/futures basis controls",()=>{
 const e={...base,index:{venueOpen:true,volatilityHalted:false,advanceDeclineRatio:1.2,constituentBreadthPct:65,topConstituentConcentrationPct:10,cashFuturesBasisPct:0.02}};
 assert.equal(assessSystemRisk("INDEX",e,p).status,"CLEAR");
 assert.equal(assessSystemRisk("INDEX",{...e,index:{...e.index,volatilityHalted:true}},p).status,"PAUSE_SYSTEM");
 assert.equal(assessSystemRisk("INDEX",base,p).status,"PAUSE_SYSTEM");
});
test("precious metals have dedicated macro and contract checks",()=>{
 const e={...base,metals:{sessionOpen:true,realYieldDataCurrent:true,centralBankDemandKnown:true,spotFuturesBasisPct:0.02,contractVerified:true,deliveryKnown:true}};
 assert.equal(assessSystemRisk("PRECIOUS_METALS",e,p).status,"CLEAR");
 assert.equal(assessSystemRisk("PRECIOUS_METALS",{...e,metals:{...e.metals,realYieldDataCurrent:false}},p).status,"PAUSE_SYSTEM");
});
test("energy and agriculture validate their own supply and seasonal risks",()=>{
 const energy={...base,commodity:{inventoryCurrent:true,deliveryKnown:true,expiryKnown:true,weatherOrSupplyShock:false,weatherDataCurrent:true,productionDisruptionScore:10}};
 assert.equal(assessSystemRisk("ENERGY",energy,p).status,"CLEAR");
 assert.equal(assessSystemRisk("ENERGY",{...energy,commodity:{...energy.commodity,weatherOrSupplyShock:true}},p).status,"PAUSE_SYSTEM");
 const agriculture={...base,commodity:{inventoryCurrent:true,deliveryKnown:true,expiryKnown:true,weatherOrSupplyShock:false,weatherDataCurrent:true,cropReportCurrent:true,seasonalityYears:10}};
 assert.equal(assessSystemRisk("AGRICULTURE",agriculture,p).status,"CLEAR");
 assert.equal(assessSystemRisk("AGRICULTURE",{...agriculture,commodity:{...agriculture.commodity,seasonalityYears:2}},p).status,"PAUSE_SYSTEM");
});
test("futures first notice and delivery and options assignment/max-loss are independent controls",()=>{
 const futures={...base,futures:{contractVerified:true,expiryKnown:true,firstNoticeDateKnown:true,settlementKnown:true,deliveryEligible:true,openInterest:10000,rollDays:20,variationMarginStressPct:10}};
 assert.equal(assessSystemRisk("FUTURES",futures,p).status,"CLEAR");
 assert.equal(assessSystemRisk("FUTURES",{...futures,futures:{...futures.futures,firstNoticeDateKnown:false}},p).status,"PAUSE_SYSTEM");
 const options={...base,options:{contractVerified:true,expiryKnown:true,settlementKnown:true,exerciseStyleKnown:true,assignmentRiskKnown:true,impliedVolatilityPct:25,liquidityScore:90,maxLossKnown:true,marginStressPct:10}};
 assert.equal(assessSystemRisk("OPTIONS",options,p).status,"CLEAR");
 assert.equal(assessSystemRisk("OPTIONS",{...options,options:{...options.options,assignmentRiskKnown:false}},p).status,"PAUSE_SYSTEM");
});
