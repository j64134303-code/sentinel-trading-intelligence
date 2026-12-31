import type { AssetClass } from "./instruments.ts";

/**
 * Evidence-led market driver analysis. A listed driver is a research requirement,
 * not a claim that it always moves price in one direction.
 */
export type MarketDriver =
  | "MONETARY_POLICY" | "REAL_RATES" | "INFLATION" | "EMPLOYMENT" | "GROWTH"
  | "FISCAL_POLICY" | "CURRENCY_STRENGTH" | "GEOPOLITICS" | "RISK_SENTIMENT"
  | "POSITIONING" | "LIQUIDITY" | "VOLATILITY" | "SUPPLY_DEMAND"
  | "INVENTORIES" | "PRODUCTION" | "WEATHER" | "TRANSPORT_STORAGE"
  | "SEASONALITY" | "TRADE_POLICY" | "EARNINGS" | "VALUATION"
  | "CASH_FLOW" | "CORPORATE_ACTIONS" | "SECTOR_ROTATION" | "FUND_FLOWS"
  | "INDEX_BREADTH" | "CREDIT_RISK" | "YIELD_CURVE" | "DURATION"
  | "CARRY_BASIS" | "EXPIRY_ROLL" | "VOLATILITY_SURFACE"
  | "NETWORK_ACTIVITY" | "TOKEN_SUPPLY" | "PROTOCOL_GOVERNANCE"
  | "REGULATION" | "VENUE_COUNTERPARTY" | "ON_CHAIN_FLOWS"
  | "OPTIONS_POSITIONING" | "DIVIDENDS";

export type DriverHorizon = "SECONDS_TO_MINUTES" | "INTRADAY" | "DAYS_TO_WEEKS" | "MONTHS_TO_YEARS";
export type DriverDirection = "POSITIVE" | "NEGATIVE" | "MIXED" | "UNKNOWN";
export interface DriverRequirement {
  driver: MarketDriver;
  horizons: DriverHorizon[];
  whyItMatters: string;
  transmission: string;
  requiredEvidence: string[];
}
export interface DriverObservation {
  driver: MarketDriver;
  valueZScore: number;
  previousZScore: number;
  observedAt: number;
  availableAt: number;
  vintageId: string;
  sourceGroups: string[];
  regimeId: string;
  /** Calibrated instrument + horizon + regime sensitivity, in basis points per sigma. */
  exposureBpsPerSigma: number;
  calibrationSamples: number;
  calibratedAt: number;
  validatedThrough: number;
  calibrationId: string;
}
export interface DriverIntelligenceInput {
  symbol: string;
  assetClass: AssetClass;
  horizon: DriverHorizon;
  regimeId: string;
  now: number;
  maxAgeMs: number;
  observations: DriverObservation[];
}
export interface DriverIntelligencePolicy {
  minimumIndependentGroups: number;
  minimumCalibrationSamples: number;
  maxCalibrationAgeMs: number;
  maxAbsShockZScore: number;
  maxAbsExposureBpsPerSigma: number;
  maxObservations: number;
}
export interface DriverContribution {
  driver: MarketDriver;
  shockZScore: number;
  changeZScore: number;
  exposureBpsPerSigma: number;
  estimatedContributionBps: number;
  sourceGroups: number;
}
export interface DriverIntelligenceResult {
  status: "READY" | "CAUTION" | "BLOCK";
  symbol: string;
  assetClass: AssetClass;
  horizon: DriverHorizon;
  regimeId: string;
  contributions: DriverContribution[];
  netEstimatedImpactBps: number | null;
  grossEstimatedImpactBps: number | null;
  disagreementRatio: number | null;
  confidence: number;
  findings: { code: string; severity: "INFO" | "CAUTION" | "BLOCK"; message: string }[];
  isCausalProof: false;
  isTradeSignal: false;
  orderAuthorised: false;
}

const all: MarketDriver[] = [
 "MONETARY_POLICY","REAL_RATES","INFLATION","EMPLOYMENT","GROWTH","FISCAL_POLICY",
 "CURRENCY_STRENGTH","GEOPOLITICS","RISK_SENTIMENT","POSITIONING","LIQUIDITY","VOLATILITY",
 "SUPPLY_DEMAND","INVENTORIES","PRODUCTION","WEATHER","TRANSPORT_STORAGE","SEASONALITY",
 "TRADE_POLICY","EARNINGS","VALUATION","CASH_FLOW","CORPORATE_ACTIONS","SECTOR_ROTATION",
 "FUND_FLOWS","INDEX_BREADTH","CREDIT_RISK","YIELD_CURVE","DURATION","CARRY_BASIS",
 "EXPIRY_ROLL","VOLATILITY_SURFACE","NETWORK_ACTIVITY","TOKEN_SUPPLY","PROTOCOL_GOVERNANCE",
 "REGULATION","VENUE_COUNTERPARTY","ON_CHAIN_FLOWS","OPTIONS_POSITIONING","DIVIDENDS"
];
const shared: DriverRequirement[] = [
 {driver:"MONETARY_POLICY",horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Policy rates and guidance change discount rates, funding costs and currency returns.",transmission:"Policy expectations -> yield curves and real rates -> currency, bond and equity valuation.",requiredEvidence:["official decision and statement","rate futures or OIS repricing","independent central-bank communication"]},
 {driver:"INFLATION",horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Inflation changes real purchasing power and the expected policy path.",transmission:"Actual versus consensus and revisions -> expected rates and margins -> asset repricing.",requiredEvidence:["official release vintage","consensus timestamp","historical surprise distribution"]},
 {driver:"GROWTH",horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Growth affects earnings, commodity demand, credit quality and policy expectations.",transmission:"Activity data -> revenue and demand expectations -> earnings, spreads and yields.",requiredEvidence:["official activity data","revisions and survey dispersion","country or sector exposure"]},
 {driver:"CURRENCY_STRENGTH",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Currency moves alter relative returns and translated asset prices.",transmission:"Rate and flow differentials -> FX repricing -> imported inflation and cross-border returns.",requiredEvidence:["independent spot quotes","rate differential","currency exposure mapping"]},
 {driver:"GEOPOLITICS",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Conflict, sanctions and political decisions can disrupt supply, access and risk appetite.",transmission:"Verified event -> affected supply, routes or counterparties -> repricing and liquidity shock.",requiredEvidence:["verified primary-source event","affected exposure mapping","market confirmation"]},
 {driver:"RISK_SENTIMENT",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Risk appetite changes demand for risky assets, safe havens and funding.",transmission:"Volatility and credit conditions -> de-risking or leverage -> correlated flows.",requiredEvidence:["cross-asset price confirmation","volatility and credit indicators","positioning or flow evidence"]},
 {driver:"POSITIONING",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Crowded positions can amplify squeezes, liquidations and reversals.",transmission:"Crowding plus catalyst -> forced buying/selling -> nonlinear price and liquidity response.",requiredEvidence:["dated positioning data","open interest or dealer exposure","liquidation/flow data where available"]},
 {driver:"LIQUIDITY",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Depth and spreads determine whether price moves can be entered or exited safely.",transmission:"Depth withdrawal -> larger impact and slippage -> weaker executable edge.",requiredEvidence:["timestamped bid/ask depth","spread and turnover","venue health and independent feeds"]},
 {driver:"VOLATILITY",horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Volatility changes risk, option prices, stop distance and position capacity.",transmission:"Volatility regime shift -> risk budget and hedging changes -> repricing.",requiredEvidence:["realised volatility history","implied volatility where relevant","regime-specific calibration"]},
 {driver:"REGULATION",horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Rules can change product access, costs, capital and counterparty viability.",transmission:"Official rule or enforcement -> eligibility and cashflow changes -> repricing.",requiredEvidence:["official regulator publication","effective date and jurisdiction","instrument/provider applicability"]}
];
const specific: Record<AssetClass, MarketDriver[]> = {
 FOREX:["MONETARY_POLICY","REAL_RATES","INFLATION","EMPLOYMENT","GROWTH","FISCAL_POLICY","CURRENCY_STRENGTH","GEOPOLITICS","RISK_SENTIMENT","POSITIONING","LIQUIDITY","CARRY_BASIS"],
 PRECIOUS_METAL:["REAL_RATES","CURRENCY_STRENGTH","INFLATION","MONETARY_POLICY","GEOPOLITICS","RISK_SENTIMENT","POSITIONING","LIQUIDITY","SUPPLY_DEMAND"],
 ENERGY:["SUPPLY_DEMAND","INVENTORIES","PRODUCTION","WEATHER","GEOPOLITICS","TRANSPORT_STORAGE","TRADE_POLICY","CARRY_BASIS","EXPIRY_ROLL","LIQUIDITY"],
 AGRICULTURE:["SUPPLY_DEMAND","INVENTORIES","WEATHER","SEASONALITY","TRADE_POLICY","TRANSPORT_STORAGE","PRODUCTION","EXPIRY_ROLL","LIQUIDITY"],
 INDIVIDUAL_STOCK:["EARNINGS","VALUATION","CASH_FLOW","GROWTH","MONETARY_POLICY","SECTOR_ROTATION","CORPORATE_ACTIONS","DIVIDENDS","POSITIONING","LIQUIDITY","REGULATION"],
 ETF:["FUND_FLOWS","SUPPLY_DEMAND","VALUATION","SECTOR_ROTATION","INDEX_BREADTH","CURRENCY_STRENGTH","LIQUIDITY","CORPORATE_ACTIONS"],
 INDEX:["INDEX_BREADTH","EARNINGS","MONETARY_POLICY","REAL_RATES","GROWTH","SECTOR_ROTATION","VOLATILITY","POSITIONING","LIQUIDITY"],
 BOND:["YIELD_CURVE","REAL_RATES","INFLATION","MONETARY_POLICY","CREDIT_RISK","FISCAL_POLICY","GROWTH","CURRENCY_STRENGTH","LIQUIDITY"],
 FUTURE:["SUPPLY_DEMAND","INVENTORIES","PRODUCTION","WEATHER","CARRY_BASIS","EXPIRY_ROLL","TRANSPORT_STORAGE","LIQUIDITY","POSITIONING"],
 OPTION:["VOLATILITY_SURFACE","VOLATILITY","OPTIONS_POSITIONING","MONETARY_POLICY","DIVIDENDS","EXPIRY_ROLL","LIQUIDITY","CARRY_BASIS"],
 CRYPTO:["NETWORK_ACTIVITY","TOKEN_SUPPLY","PROTOCOL_GOVERNANCE","ON_CHAIN_FLOWS","REGULATION","VENUE_COUNTERPARTY","CARRY_BASIS","POSITIONING","LIQUIDITY","RISK_SENTIMENT","VOLATILITY"]
};
const descriptions: Record<MarketDriver, Omit<DriverRequirement,"driver">> = {
 MONETARY_POLICY:shared[0], INFLATION:shared[1], GROWTH:shared[2], CURRENCY_STRENGTH:shared[3], GEOPOLITICS:shared[4], RISK_SENTIMENT:shared[5], POSITIONING:shared[6], LIQUIDITY:shared[7], VOLATILITY:shared[8], REGULATION:shared[9],
 REAL_RATES:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Real yields influence discount rates, currencies and non-yielding asset opportunity cost.",transmission:"Nominal yields less inflation expectations -> real yield repricing -> valuation and FX effects.",requiredEvidence:["nominal yield curve","inflation breakevens or expectations","matched maturity and timestamp"]},
 EMPLOYMENT:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Labour conditions influence household demand, wage pressure and central-bank policy.",transmission:"Jobs and wage surprises -> consumption/inflation expectations -> policy and earnings.",requiredEvidence:["official labour release","wage and participation details","consensus and revisions"]},
 FISCAL_POLICY:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Taxes, spending and debt issuance affect growth, supply of bonds and risk premia.",transmission:"Budget/issuance change -> demand and term premium -> yields, FX and sector returns.",requiredEvidence:["official budget or debt issuance","implementation dates","fiscal sustainability context"]},
 SUPPLY_DEMAND:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Physical scarcity or surplus drives commodity and token economics.",transmission:"Production and consumption balance -> inventories and availability -> spot and curve.",requiredEvidence:["production and consumption data","inventory balance","physical-market basis"]},
 INVENTORIES:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Inventory changes reveal near-term tightness or oversupply.",transmission:"Observed stocks versus expectations -> scarcity premium -> curve repricing.",requiredEvidence:["official inventory release","consensus and revisions","reporting coverage"]},
 PRODUCTION:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Output constraints and capacity shifts change supply and marginal cost.",transmission:"Capacity, outages or quotas -> expected supply -> forward curve and spreads.",requiredEvidence:["producer or official output data","outage duration","capacity and spare capacity"]},
 WEATHER:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Weather affects crop yields, heating/cooling demand and transport.",transmission:"Forecast anomaly -> expected yield or consumption -> inventory and price risk.",requiredEvidence:["dated ensemble forecasts","realised conditions","crop/consumption exposure"]},
 TRANSPORT_STORAGE:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Pipelines, ports, shipping and storage constrain deliverable supply.",transmission:"Route/storage bottleneck -> regional basis and delivery premium -> curve shift.",requiredEvidence:["verified capacity and outage data","freight/storage rates","regional basis"]},
 SEASONALITY:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Recurring calendars influence production, demand and liquidity but can fail under regime change.",transmission:"Calendar phase -> conditional historical distribution -> scenario, never deterministic forecast.",requiredEvidence:["multiple independent years","out-of-sample seasonal test","structural break check"]},
 TRADE_POLICY:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Tariffs, quotas and restrictions alter trade flows and relative costs.",transmission:"Policy change -> landed cost and route substitution -> margins and regional price spreads.",requiredEvidence:["official legal text","effective date","product and country mapping"]},
 EARNINGS:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Earnings and forward guidance update expected company cash flows.",transmission:"Results versus expectations -> forecast revisions -> valuation and sector spillover.",requiredEvidence:["time-stamped filing","consensus vintage","guidance and segment breakdown"]},
 VALUATION:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Price relative to sustainable cashflows and peers influences long-run return distribution.",transmission:"Cashflow/rate assumptions -> discounted value and risk premium -> repricing.",requiredEvidence:["point-in-time financials","peer and sector context","explicit model assumptions"]},
 CASH_FLOW:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Cash generation and funding needs influence solvency and equity value.",transmission:"Operating/investing cashflow -> funding gap or resilience -> credit and equity repricing.",requiredEvidence:["audited statements","working capital details","debt maturity schedule"]},
 CORPORATE_ACTIONS:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Splits, dividends, mergers and issuance change price series and claims.",transmission:"Official action -> adjusted units or entitlements -> mechanical and fundamental price effects.",requiredEvidence:["issuer/exchange notice","ex-date and effective date","adjustment methodology"]},
 SECTOR_ROTATION:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Capital rotates across industries as growth, rates and risk preferences change.",transmission:"Relative earnings/rates/risk -> sector flows -> constituent dispersion.",requiredEvidence:["sector total-return series","breadth and flows","point-in-time sector mapping"]},
 FUND_FLOWS:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Creation/redemption and investor flows can push ETF prices away from underlying value.",transmission:"Subscriptions/redemptions -> basket trading -> NAV premium/discount and tracking.",requiredEvidence:["dated flow data","holdings and NAV","creation/redemption status"]},
 INDEX_BREADTH:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Index returns can hide narrow leadership or broad participation.",transmission:"Advancers/decliners and concentration -> robustness of index move -> reversal risk.",requiredEvidence:["constituent-level returns","point-in-time weights","corporate action adjusted prices"]},
 CREDIT_RISK:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Default probability and recovery expectations alter bond spreads and funding.",transmission:"Credit fundamentals and liquidity -> spread and refinancing risk -> price/yield.",requiredEvidence:["issuer financials","rating and default data","bond spread and liquidity"]},
 YIELD_CURVE:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Curve level, slope and shape encode policy, growth, inflation and term premia.",transmission:"Maturity-specific yields -> duration and reinvestment -> bond and cross-asset valuation.",requiredEvidence:["synchronised maturity curve","benchmark definitions","point-in-time curve history"]},
 DURATION:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Duration and convexity determine bond price sensitivity to yield changes.",transmission:"Yield shock x duration/convexity -> approximate repricing, then full repricer validation.",requiredEvidence:["cashflow schedule","day-count convention","duration and convexity source"]},
 CARRY_BASIS:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Funding, storage, dividends and derivative basis affect convergence and holding costs.",transmission:"Spot-forward relationship -> carry and basis changes -> relative-value repricing.",requiredEvidence:["matched spot and forward quotes","funding/storage/dividend inputs","settlement conventions"]},
 EXPIRY_ROLL:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Expiry, roll and delivery mechanics can dominate nearby contract prices.",transmission:"Open interest migration and notice dates -> liquidity shift and delivery constraints.",requiredEvidence:["official contract calendar","open interest by maturity","delivery and notice rules"]},
 VOLATILITY_SURFACE:{horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Implied volatility, skew and term structure price uncertainty and tail demand.",transmission:"Underlying and hedging flows -> implied vol surface -> option value and Greeks.",requiredEvidence:["synchronised option chain","surface quality and arbitrage checks","underlying price and rates"]},
 NETWORK_ACTIVITY:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Usage, fees, security and network demand can affect crypto utility and confidence.",transmission:"On-chain usage and network health -> utility/security expectations -> token demand.",requiredEvidence:["chain-specific raw metrics","entity-adjusted flow methodology","network uptime and security events"]},
 TOKEN_SUPPLY:{horizons:["DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Issuance, unlocks, burns and concentration affect available supply and sell pressure.",transmission:"Supply schedule and holder behaviour -> float and liquidity -> price impact.",requiredEvidence:["verified token contract","vesting/unlock schedule","holder concentration and exchange flows"]},
 PROTOCOL_GOVERNANCE:{horizons:["INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"],whyItMatters:"Protocol upgrades, governance and exploits can change functionality and risk.",transmission:"Verified proposal/incident -> code or governance change -> usage and venue risk.",requiredEvidence:["official proposal or audit","activation status","independent security reporting"]},
 VENUE_COUNTERPARTY:{horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Venue solvency, outages and custody restrictions can break price discovery or access.",transmission:"Venue impairment -> withdrawal/settlement uncertainty -> basis dislocation and liquidity loss.",requiredEvidence:["official venue status","withdrawal and settlement tests","independent cross-venue prices"]},
 ON_CHAIN_FLOWS:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Exchange and large-holder flows may reveal supply movement but labels are uncertain.",transmission:"Entity-adjusted transfer -> possible available supply -> verify with market and venue data.",requiredEvidence:["raw transaction provenance","entity-label confidence","exchange balance methodology"]},
 OPTIONS_POSITIONING:{horizons:["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Dealer and customer positioning can alter hedging flows around strikes and expiries.",transmission:"Positioning plus underlying move -> hedge demand -> local gamma/volatility effects.",requiredEvidence:["dated open interest","dealer positioning methodology","expiry and strike coverage"]},
 DIVIDENDS:{horizons:["INTRADAY","DAYS_TO_WEEKS"],whyItMatters:"Dividend expectations affect equity valuation, option pricing and futures basis.",transmission:"Declared/expected distributions -> ex-date adjustment and carry -> cash/derivative repricing.",requiredEvidence:["issuer announcement","ex/pay dates","tax and withholding treatment"]}
};
export function getMarketDriverRequirements(assetClass: AssetClass): DriverRequirement[] {
 return specific[assetClass].map(driver => ({driver,...descriptions[driver],horizons:[...descriptions[driver].horizons],requiredEvidence:[...descriptions[driver].requiredEvidence]}));
}
export function getAllMarketDrivers(): MarketDriver[] { return [...all]; }
const fail=(input:DriverIntelligenceInput,code:string,message:string):DriverIntelligenceResult=>({status:"BLOCK",symbol:input?.symbol??"",assetClass:input?.assetClass??"FOREX",horizon:input?.horizon??"INTRADAY",regimeId:input?.regimeId??"",contributions:[],netEstimatedImpactBps:null,grossEstimatedImpactBps:null,disagreementRatio:null,confidence:0,findings:[{code,severity:"BLOCK",message}],isCausalProof:false,isTradeSignal:false,orderAuthorised:false});
export function assessMarketDriverIntelligence(input:DriverIntelligenceInput,policy:DriverIntelligencePolicy):DriverIntelligenceResult {
 if(!input||!policy||typeof input.symbol!=="string"||!input.symbol.trim()||!input.regimeId?.trim()||!Number.isFinite(input.now)||!Number.isFinite(input.maxAgeMs)||input.maxAgeMs<=0||!["SECONDS_TO_MINUTES","INTRADAY","DAYS_TO_WEEKS","MONTHS_TO_YEARS"].includes(input.horizon)||!Number.isInteger(policy.minimumIndependentGroups)||policy.minimumIndependentGroups<2||!Number.isInteger(policy.minimumCalibrationSamples)||policy.minimumCalibrationSamples<30||!Number.isFinite(policy.maxCalibrationAgeMs)||policy.maxCalibrationAgeMs<=0||!Number.isFinite(policy.maxAbsShockZScore)||policy.maxAbsShockZScore<=0||!Number.isFinite(policy.maxAbsExposureBpsPerSigma)||policy.maxAbsExposureBpsPerSigma<=0||!Number.isInteger(policy.maxObservations)||policy.maxObservations<1||policy.maxObservations>200)return fail(input,"INVALID_INPUT_OR_POLICY","A bounded, explicit driver policy and valid instrument identity are required");
 if(!Array.isArray(input.observations)||input.observations.length===0||input.observations.length>policy.maxObservations)return fail(input,"OBSERVATION_COUNT_INVALID","Driver evidence is empty or exceeds the configured bound");
 const required=getMarketDriverRequirements(input.assetClass).filter(x=>x.horizons.includes(input.horizon));
 const requiredDrivers=new Set(required.map(x=>x.driver));
 const seen=new Set<string>();const findings:DriverIntelligenceResult["findings"]=[];
 const contributions:DriverContribution[]=[];
 for(const o of input.observations){
  if(!o||!requiredDrivers.has(o.driver)||seen.has(o.driver)||!Number.isFinite(o.valueZScore)||!Number.isFinite(o.previousZScore)||!Number.isFinite(o.observedAt)||!Number.isFinite(o.availableAt)||o.observedAt>input.now||o.availableAt>input.now||o.availableAt<o.observedAt||input.now-o.observedAt>input.maxAgeMs||!o.vintageId?.trim()||!o.regimeId?.trim()||o.regimeId!==input.regimeId||!Array.isArray(o.sourceGroups)||o.sourceGroups.some(x=>typeof x!=="string"||!x.trim())||new Set(o.sourceGroups).size!==o.sourceGroups.length||o.sourceGroups.length<policy.minimumIndependentGroups||!Number.isFinite(o.exposureBpsPerSigma)||Math.abs(o.exposureBpsPerSigma)>policy.maxAbsExposureBpsPerSigma||!Number.isInteger(o.calibrationSamples)||o.calibrationSamples<policy.minimumCalibrationSamples||!Number.isFinite(o.calibratedAt)||o.calibratedAt>input.now||input.now-o.calibratedAt>policy.maxCalibrationAgeMs||!Number.isFinite(o.validatedThrough)||o.validatedThrough>input.now||o.validatedThrough<o.calibratedAt||!o.calibrationId?.trim())return fail(input,"DRIVER_EVIDENCE_INVALID","Driver evidence is stale, duplicated, uncalibrated, regime-mismatched or lacks independent provenance");
  if(Math.abs(o.valueZScore)>policy.maxAbsShockZScore)return fail(input,"DRIVER_SHOCK_OUT_OF_RANGE","A driver shock is outside the validated model range; do not extrapolate");
  seen.add(o.driver);
  const contribution=o.valueZScore*o.exposureBpsPerSigma;
  contributions.push({driver:o.driver,shockZScore:o.valueZScore,changeZScore:o.valueZScore-o.previousZScore,exposureBpsPerSigma:o.exposureBpsPerSigma,estimatedContributionBps:contribution,sourceGroups:o.sourceGroups.length});
 }
 const missing=required.filter(x=>!seen.has(x.driver));
 if(missing.length)findings.push({code:"DRIVER_COVERAGE_INCOMPLETE",severity:"CAUTION",message:"Missing required horizon-relevant drivers: "+missing.map(x=>x.driver).join(", ")});
 const net=contributions.reduce((s,x)=>s+x.estimatedContributionBps,0);
 const gross=contributions.reduce((s,x)=>s+Math.abs(x.estimatedContributionBps),0);
 const disagreement=gross===0?0:1-Math.abs(net)/gross;
 if(disagreement>0.5)findings.push({code:"DRIVER_CONFLICT",severity:"CAUTION",message:"Material driver contributions oppose one another; net impact is fragile"});
 if(missing.length>0)findings.push({code:"NO_CAUSAL_CERTAINTY",severity:"INFO",message:"Driver sensitivities are conditional historical estimates, not proof that a factor caused the price move"});
 const confidence=Math.max(0,Math.min(1,(contributions.length/Math.max(1,required.length))*(1-disagreement)*Math.min(1,contributions.length/4)));
 const status=missing.length||disagreement>0.5?"CAUTION":"READY";
 return {status,symbol:input.symbol,assetClass:input.assetClass,horizon:input.horizon,regimeId:input.regimeId,contributions,netEstimatedImpactBps:net,grossEstimatedImpactBps:gross,disagreementRatio:disagreement,confidence,findings,isCausalProof:false,isTradeSignal:false,orderAuthorised:false};
}
