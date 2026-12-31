export type SpecialistInstrument =
 | {kind:"FOREX";symbol:string;baseCurrency:string;quoteCurrency:string;unitsPerLot:number}
 | {kind:"SPOT";assetClass:"CRYPTO"|"INDIVIDUAL_STOCK"|"ETF";symbol:string;quoteCurrency:string;unitsPerContract:number}
 | {kind:"CFD";symbol:string;quoteCurrency:string;unitsPerContract:number;cashSettled:true}
 | {kind:"FUTURE";symbol:string;quoteCurrency:string;contractMultiplier:number;settlement:"DAILY_VARIATION";expiryAt:number;firstNoticeAt?:number}
 | {kind:"PERPETUAL";symbol:string;quoteCurrency:string;contractMultiplier:number;payoff:"LINEAR";fundingIntervalMs:number}
 | {kind:"OPTION";symbol:string;underlying:string;quoteCurrency:string;contractMultiplier:number;right:"CALL"|"PUT";strike:number;expiryAt:number;exercise:"EUROPEAN"|"AMERICAN";settlement:"CASH"|"PHYSICAL"}
 | {kind:"BOND";symbol:string;quoteCurrency:string;faceValuePerContract:number;priceConvention:"CLEAN_PRICE_PER_100";maturityAt:number};
export interface SpecialistPosition {positionId:string;instrument:SpecialistInstrument;quantity:number;averageEntryPrice:number;accountingReferencePrice:number;cumulativeRealisedPnlQuote:number;}
export interface VerifiedInstrumentMark {symbol:string;price:number;observedAt:number;sourceId:string;independenceGroup:string;authenticated:boolean;independentlyVerified:boolean;}
export interface VerifiedFxConversion {fromCurrency:string;toCurrency:string;rate:number;observedAt:number;sourceId:string;independenceGroup:string;authenticated:boolean;independentlyVerified:boolean;}
export interface SpecialistCostEvidence {currency:string;commission:number;exchangeFees:number;taxes:number;borrow:number;financing:number;funding:number;observedAt:number;sourceId:string;authenticated:boolean;}
export interface SpecialistAccountingPolicy {accountCurrency:string;asOf:number;maxMarkAgeMs:number;maxFxAgeMs:number;maxCostAgeMs:number;minimumIndependentFxGroups:number;}
export interface SpecialistAccountingResult {status:"COMPLETE"|"INCOMPLETE"|"HALT";instrumentKind?:SpecialistInstrument["kind"];symbol?:string;signedQuantity?:number;markPrice?:number;notionalQuote?:number;unrealisedPnlQuote?:number;realisedPnlQuote?:number;accruedInterestQuote?:number;dirtyBondPrice?:number;grossExposureAccount?:number;unrealisedPnlAccount?:number;costsAccount?:number;netUnrealisedAfterCostsAccount?:number;requiredMarginAccount?:number;cashPrincipalQuote?:number;reasons:string[];isTradeInstruction:false;}
const CURRENCY=/^[A-Z]{3}$/;
const finite=(n:number)=>Number.isFinite(n)&&Math.abs(n)<Number.MAX_SAFE_INTEGER;
const positive=(n:number)=>finite(n)&&n>0;
const nonNegative=(n:number)=>finite(n)&&n>=0;
const ageValid=(observed:number,now:number,max:number)=>finite(observed)&&observed<=now&&now-observed<=max;
function halt(reason:string):SpecialistAccountingResult{return {status:"HALT",reasons:[reason],isTradeInstruction:false};}
function incomplete(reason:string):SpecialistAccountingResult{return {status:"INCOMPLETE",reasons:[reason],isTradeInstruction:false};}
function quoteNotional(p:SpecialistPosition,price:number):number {const i=p.instrument;switch(i.kind){case "FOREX":return Math.abs(p.quantity)*i.unitsPerLot*price;case "SPOT":case "CFD":return Math.abs(p.quantity)*i.unitsPerContract*price;case "FUTURE":case "PERPETUAL":case "OPTION":return Math.abs(p.quantity)*i.contractMultiplier*price;case "BOND":return Math.abs(p.quantity)*i.faceValuePerContract*price/100;}}
function pnlQuote(p:SpecialistPosition,mark:number):number {const i=p.instrument;if(i.kind==="FOREX")return p.quantity*i.unitsPerLot*(mark-p.accountingReferencePrice);if(i.kind==="SPOT"||i.kind==="CFD")return p.quantity*i.unitsPerContract*(mark-p.accountingReferencePrice);if(i.kind==="FUTURE"||i.kind==="PERPETUAL"||i.kind==="OPTION")return p.quantity*i.contractMultiplier*(mark-p.accountingReferencePrice);return p.quantity*i.faceValuePerContract*(mark-p.accountingReferencePrice)/100;}
function quoteCurrency(i:SpecialistInstrument):string{return i.quoteCurrency;}
/** Explicit product economics; never substitutes a generic price-times-quantity formula. */
export function assessSpecialistInstrumentAccounting(p:SpecialistPosition,mark:VerifiedInstrumentMark,fx:readonly VerifiedFxConversion[],costs:SpecialistCostEvidence,policy:SpecialistAccountingPolicy):SpecialistAccountingResult {
 if(!p||!p.instrument||!mark||!costs||!policy)return halt("Accounting input is missing");
 const i=p.instrument;
 if(!p.positionId?.trim()||!i.symbol?.trim()||i.symbol!==mark.symbol||!finite(p.quantity)||p.quantity===0||!positive(p.averageEntryPrice)||!positive(p.accountingReferencePrice)||!finite(p.cumulativeRealisedPnlQuote)||!positive(mark.price)||!mark.authenticated||!mark.independentlyVerified||!mark.sourceId?.trim()||!mark.independenceGroup?.trim()||!ageValid(mark.observedAt,policy.asOf,policy.maxMarkAgeMs))return incomplete("Position or independently verified mark is missing, invalid or stale");
 if(!CURRENCY.test(quoteCurrency(i))||!CURRENCY.test(policy.accountCurrency))return halt("Instrument or account currency is invalid");
 if(!positive(policy.maxMarkAgeMs)||!positive(policy.maxFxAgeMs)||!positive(policy.maxCostAgeMs)||!Number.isInteger(policy.minimumIndependentFxGroups)||policy.minimumIndependentFxGroups<1)return halt("Accounting policy is invalid");
 if(i.kind==="FOREX"&&(!CURRENCY.test(i.baseCurrency)||!positive(i.unitsPerLot)||i.baseCurrency===i.quoteCurrency))return halt("Forex contract specification is invalid");
 if((i.kind==="SPOT"||i.kind==="CFD")&&!positive(i.unitsPerContract))return halt("Cash/CFD contract multiplier is invalid");
 if(i.kind==="CFD"&&i.cashSettled!==true)return halt("CFD settlement model is unsupported");
 if(i.kind==="FUTURE"&&(!positive(i.contractMultiplier)||i.settlement!=="DAILY_VARIATION"||!finite(i.expiryAt)||i.expiryAt<=policy.asOf||(i.firstNoticeAt!==undefined&&i.firstNoticeAt<=policy.asOf)))return halt("Future contract, delivery or variation-margin specification is invalid");
 if(i.kind==="PERPETUAL"&&(!positive(i.contractMultiplier)||i.payoff!=="LINEAR"||!positive(i.fundingIntervalMs)))return halt("Only explicitly linear perpetual contracts are supported");
 if(i.kind==="OPTION"&&(!positive(i.contractMultiplier)||!positive(i.strike)||!finite(i.expiryAt)||i.expiryAt<=policy.asOf||!["CALL","PUT"].includes(i.right)||!["EUROPEAN","AMERICAN"].includes(i.exercise)||!["CASH","PHYSICAL"].includes(i.settlement)))return halt("Option contract or exercise specification is invalid");
 if(i.kind==="BOND"&&(!positive(i.faceValuePerContract)||i.priceConvention!=="CLEAN_PRICE_PER_100"||!finite(i.maturityAt)||i.maturityAt<=policy.asOf))return halt("Bond face value, price convention or maturity is invalid");
 if(i.kind==="OPTION")return incomplete("Option valuation requires a verified volatility surface, Greeks, exercise/assignment and settlement evidence; a premium mark alone is insufficient");
 if(i.kind==="BOND")return incomplete("Bond valuation requires accrued interest, coupon schedule, day-count convention, credit terms and dirty-price settlement evidence");
 if(i.kind==="FUTURE"&&i.firstNoticeAt!==undefined&&policy.asOf>=i.firstNoticeAt)return halt("Future reached first-notice/delivery restriction; explicit delivery adapter required");
 if(!CURRENCY.test(costs.currency)||!ageValid(costs.observedAt,policy.asOf,policy.maxCostAgeMs)||!costs.authenticated||!costs.sourceId?.trim()||![costs.commission,costs.exchangeFees,costs.taxes,costs.borrow,costs.financing,costs.funding].every(nonNegative))return incomplete("Authenticated, fresh and itemised cost evidence is required");
 if(costs.currency!==quoteCurrency(i))return halt("Cost currency differs from instrument settlement currency");
 if(i.kind!=="PERPETUAL"&&costs.funding!==0)return halt("Funding cashflows are only valid for perpetual contracts");
 if(i.kind!=="SPOT"&&i.kind!=="CFD"&&costs.borrow!==0)return halt("Borrow cost supplied for unsupported product model");
 if(i.kind==="PERPETUAL"&&costs.funding!==0&&policy.asOf%i.fundingIntervalMs!==0)return incomplete("Perpetual funding event is not aligned to contract funding interval");
 let notional:number,pnl:number;try{notional=quoteNotional(p,mark.price);pnl=pnlQuote(p,mark.price);}catch{return halt("Instrument valuation arithmetic failed");}
 if(!finite(notional)||!finite(pnl))return halt("Instrument valuation overflow");
 const fxRows=fx.filter(x=>x.fromCurrency===quoteCurrency(i)&&x.toCurrency===policy.accountCurrency);let rate=1;
 if(quoteCurrency(i)!==policy.accountCurrency){const valid=fxRows.filter(x=>x.authenticated&&x.independentlyVerified&&x.sourceId.trim()&&x.independenceGroup.trim()&&positive(x.rate)&&ageValid(x.observedAt,policy.asOf,policy.maxFxAgeMs));const groups=new Set(valid.map(x=>x.independenceGroup));if(groups.size<policy.minimumIndependentFxGroups)return incomplete("Fresh independent FX conversion evidence is insufficient");const rates=valid.map(x=>x.rate).sort((a,b)=>a-b);rate=rates[Math.floor(rates.length/2)]!;if(!positive(rate))return halt("FX conversion rate is invalid");if((Math.max(...rates)-Math.min(...rates))/rate>0.002)return incomplete("Independent FX conversion sources materially disagree");}
 const costsQuote=costs.commission+costs.exchangeFees+costs.taxes+costs.borrow+costs.financing+costs.funding;const costsAccount=costsQuote*rate,pnlAccount=pnl*rate,exposure=notional*rate;
 if(![costsAccount,pnlAccount,exposure].every(finite))return halt("Account-currency conversion overflow");
 return {status:"COMPLETE",instrumentKind:i.kind,symbol:i.symbol,signedQuantity:p.quantity,markPrice:mark.price,notionalQuote:notional,unrealisedPnlQuote:pnl,realisedPnlQuote:p.cumulativeRealisedPnlQuote,grossExposureAccount:exposure,unrealisedPnlAccount:pnlAccount,costsAccount,netUnrealisedAfterCostsAccount:pnlAccount-costsAccount,reasons:[],isTradeInstruction:false};
}
export function cashSettlementForFill(i:SpecialistInstrument,quantity:number,price:number):{cashFlows:{currency:string;amount:number}[];assetUnits?:{currency:string;amount:number}}|null {if(!finite(quantity)||quantity===0||!positive(price))return null;if(i.kind==="SPOT")return {cashFlows:[{currency:i.quoteCurrency,amount:-quantity*i.unitsPerContract*price}],assetUnits:{currency:i.symbol,amount:quantity*i.unitsPerContract}};if(i.kind==="FOREX"){const base=quantity*i.unitsPerLot;return {cashFlows:[{currency:i.baseCurrency,amount:base},{currency:i.quoteCurrency,amount:-base*price}]};}return null;}
export function requiresSpecialistSettlement(i:SpecialistInstrument):boolean{return i.kind==="FUTURE"||i.kind==="OPTION"||i.kind==="PERPETUAL"||i.kind==="BOND"||i.kind==="CFD";}
