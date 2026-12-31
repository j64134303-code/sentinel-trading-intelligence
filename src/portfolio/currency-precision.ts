export interface CurrencyPrecision {currency:string;minorUnitDigits:number;}
export interface MajorCashAmount {currency:string;amount:number;}
export interface MinorCashAmount {currency:string;amountMinor:number;}
const validCurrency=(x:string)=>/^[A-Z]{3}$/.test(x);
const finite=(x:number)=>Number.isFinite(x)&&Math.abs(x)<Number.MAX_SAFE_INTEGER;
/** Converts only exactly representable amounts; never silently rounds ledger cash. */
export function majorToMinorExact(amount:MajorCashAmount,precision:CurrencyPrecision):MinorCashAmount|null {
 if(!amount||!precision||amount.currency!==precision.currency||!validCurrency(amount.currency)||!Number.isInteger(precision.minorUnitDigits)||precision.minorUnitDigits<0||precision.minorUnitDigits>6||!finite(amount.amount))return null;
 const factor=10**precision.minorUnitDigits,scaled=amount.amount*factor;
 if(!Number.isSafeInteger(Math.round(scaled))||Math.abs(scaled-Math.round(scaled))>1e-8)return null;
 return {currency:amount.currency,amountMinor:Math.round(scaled)};
}
export function minorToMajorExact(amount:MinorCashAmount,precision:CurrencyPrecision):MajorCashAmount|null {
 if(!amount||!precision||amount.currency!==precision.currency||!validCurrency(amount.currency)||!Number.isInteger(precision.minorUnitDigits)||precision.minorUnitDigits<0||precision.minorUnitDigits>6||!Number.isSafeInteger(amount.amountMinor))return null;
 return {currency:amount.currency,amount:amount.amountMinor/(10**precision.minorUnitDigits)};
}
export function convertMajorCashFlowsToMinorExact(amounts:readonly MajorCashAmount[],precisions:readonly CurrencyPrecision[]):MinorCashAmount[]|null {
 if(!Array.isArray(amounts)||!Array.isArray(precisions))return null;
 const map=new Map(precisions.map(x=>[x.currency,x]));
 if(map.size!==precisions.length)return null;
 const result:MinorCashAmount[]=[];
 for(const amount of amounts){const p=map.get(amount.currency);if(!p)return null;const converted=majorToMinorExact(amount,p);if(!converted)return null;result.push(converted);}
 return result;
}
