export type DayCountConvention="ACT/360"|"ACT/365"|"30E/360";
export interface BondAccrualInput {faceValue:number;annualCouponRate:number;previousCouponAt:number;nextCouponAt:number;asOf:number;dayCount:DayCountConvention;cleanPricePer100:number;}
export interface BondAccrualResult {accruedInterest:number;dirtyPricePer100:number;dirtyMarketValue:number;couponPeriodFraction:number;}
const DAY=86400000;
function days30E360(a:number,b:number):number {const da=new Date(a),db=new Date(b);const d1=Math.min(30,da.getUTCDate()),d2=Math.min(30,db.getUTCDate());return (db.getUTCFullYear()-da.getUTCFullYear())*360+(db.getUTCMonth()-da.getUTCMonth())*30+d2-d1;}
function yearFraction(a:number,b:number,dc:DayCountConvention):number {if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)return NaN;if(dc==="30E/360")return days30E360(a,b)/360;return (b-a)/DAY/(dc==="ACT/360"?360:365);}
export function calculateBondAccruedInterest(input:BondAccrualInput):BondAccrualResult|null {
 const {faceValue,annualCouponRate,previousCouponAt,nextCouponAt,asOf,dayCount,cleanPricePer100}=input;
 if(![faceValue,annualCouponRate,previousCouponAt,nextCouponAt,asOf,cleanPricePer100].every(Number.isFinite)||faceValue<=0||annualCouponRate<0||previousCouponAt>=nextCouponAt||asOf<previousCouponAt||asOf>nextCouponAt||cleanPricePer100<=0||!["ACT/360","ACT/365","30E/360"].includes(dayCount))return null;
 const elapsed=yearFraction(previousCouponAt,asOf,dayCount),period=yearFraction(previousCouponAt,nextCouponAt,dayCount);
 if(!Number.isFinite(elapsed)||!Number.isFinite(period)||period<=0)return null;
 const accruedInterest=faceValue*annualCouponRate*elapsed;
 const accruedPer100=accruedInterest/faceValue*100;
 return {accruedInterest,dirtyPricePer100:cleanPricePer100+accruedPer100,dirtyMarketValue:faceValue*(cleanPricePer100+accruedPer100)/100,couponPeriodFraction:elapsed/period};
}
export interface OptionExpiryInput {right:"CALL"|"PUT";exercise:"EUROPEAN"|"AMERICAN";settlement:"CASH"|"PHYSICAL";strike:number;underlyingSettlementPrice:number;contracts:number;multiplier:number;expiryAt:number;asOf:number;quoteCurrency:string;}
export interface OptionExpiryResult {intrinsicPerUnit:number;cashSettlement:number;physicalUnderlyingUnits:number;status:"SETTLED"|"PHYSICAL_DELIVERY_REQUIRED";}
export function calculateOptionExpirySettlement(x:OptionExpiryInput):OptionExpiryResult|null {
 if(![x.strike,x.underlyingSettlementPrice,x.contracts,x.multiplier,x.expiryAt,x.asOf].every(Number.isFinite)||x.strike<=0||x.underlyingSettlementPrice<=0||x.contracts===0||x.multiplier<=0||x.asOf<x.expiryAt||!/^[A-Z]{3}$/.test(x.quoteCurrency))return null;
 const intrinsic=x.right==="CALL"?Math.max(0,x.underlyingSettlementPrice-x.strike):Math.max(0,x.strike-x.underlyingSettlementPrice);
 const amount=x.contracts*x.multiplier*intrinsic;
 return x.settlement==="CASH"?{intrinsicPerUnit:intrinsic,cashSettlement:amount,physicalUnderlyingUnits:0,status:"SETTLED"}:{intrinsicPerUnit:intrinsic,cashSettlement:0,physicalUnderlyingUnits:x.contracts*x.multiplier,status:"PHYSICAL_DELIVERY_REQUIRED"};
}
export interface FuturesVariationInput {contracts:number;multiplier:number;previousSettlement:number;newSettlement:number;quoteCurrency:string;authenticated:boolean;sourceId:string;observedAt:number;asOf:number;maxAgeMs:number;}
export function calculateFuturesVariation(x:FuturesVariationInput):{currency:string;cashAmount:number}|null {
 if(![x.contracts,x.multiplier,x.previousSettlement,x.newSettlement,x.observedAt,x.asOf,x.maxAgeMs].every(Number.isFinite)||x.contracts===0||x.multiplier<=0||x.previousSettlement<=0||x.newSettlement<=0||x.observedAt>x.asOf||x.asOf-x.observedAt>x.maxAgeMs||x.maxAgeMs<=0||!x.authenticated||!x.sourceId.trim()||!/^[A-Z]{3}$/.test(x.quoteCurrency))return null;
 return {currency:x.quoteCurrency,cashAmount:x.contracts*x.multiplier*(x.newSettlement-x.previousSettlement)};
}
export interface VerifiedMarginRequirement {initialMargin:number;maintenanceMargin:number;currency:string;venue:string;instrument:string;observedAt:number;sourceId:string;authenticated:boolean;}
export function validateVerifiedMarginRequirement(x:VerifiedMarginRequirement,asOf:number,maxAgeMs:number):boolean {
 return [x.initialMargin,x.maintenanceMargin,x.observedAt,asOf,maxAgeMs].every(Number.isFinite)&&x.initialMargin>=x.maintenanceMargin&&x.maintenanceMargin>=0&&x.observedAt<=asOf&&asOf-x.observedAt<=maxAgeMs&&maxAgeMs>0&&/^[A-Z]{3}$/.test(x.currency)&&!!x.venue.trim()&&!!x.instrument.trim()&&!!x.sourceId.trim()&&x.authenticated;
}
