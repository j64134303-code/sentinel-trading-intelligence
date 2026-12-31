export interface BrokerPosition { instrument: string; quantity: number; side: "LONG" | "SHORT"; averagePrice: number; currency: string; }
export interface BrokerOrder { clientOrderId: string; brokerOrderId: string; instrument: string; status: "OPEN" | "PARTIALLY_FILLED" | "FILLED" | "CANCELLED" | "REJECTED"; requestedQuantity: number; filledQuantity: number; }
export interface BrokerSpecialistPosition {kind:string;instrument:string;quantity:number;quoteCurrency:string;averagePrice:number;venue:string;observedAt:number;contract:Readonly<Record<string,string|number>>;sourceEventId?:string;}
export interface BrokerAccountSnapshot {
  brokerId: string; accountId: string; snapshotId: string; sequence: number;
  observedAt: number; receivedAt: number; currency: string; cashMinor: number;
  equityMinor: number; marginUsedMinor: number; positions: BrokerPosition[]; orders: BrokerOrder[];
  authenticated: boolean; provenanceId: string; specialistPositions?:BrokerSpecialistPosition[];
}
export interface ExpectedBrokerState {
  brokerId: string; accountId: string; asOf: number; maxAgeMs: number;
  lastSequence: number; knownSnapshotIds: readonly string[];
  currency: string; cashMinor: number; equityMinor: number; marginUsedMinor: number;
  positions: readonly BrokerPosition[]; orders: readonly BrokerOrder[];
  unknownOrderExposureMinor: number; specialistPositions?:readonly BrokerSpecialistPosition[];
}
export type ReconciliationStatus = "RECONCILED" | "HALT";
export interface ReconciliationResult {
  status: ReconciliationStatus; permitsNewExposure: false; reasons: string[];
  checkedAt: number; snapshotSequence?: number; snapshotId?: string;
  brokerOnlyPositions: string[]; internalOnlyPositions: string[];
  brokerOnlyOrders: string[]; internalOnlyOrders: string[];
}
const finite = (n: number) => Number.isFinite(n);
const validPosition = (p: BrokerPosition) => !!p && typeof p.instrument === "string" && !!p.instrument.trim() &&
  (p.side === "LONG" || p.side === "SHORT") && finite(p.quantity) && p.quantity > 0 &&
  finite(p.averagePrice) && p.averagePrice > 0 && typeof p.currency === "string" && !!p.currency.trim();
const validOrder = (o: BrokerOrder) => !!o && !!o.clientOrderId?.trim() && !!o.brokerOrderId?.trim() &&
  !!o.instrument?.trim() && ["OPEN","PARTIALLY_FILLED","FILLED","CANCELLED","REJECTED"].includes(o.status) &&
  finite(o.requestedQuantity) && o.requestedQuantity > 0 && finite(o.filledQuantity) &&
  o.filledQuantity >= 0 && o.filledQuantity <= o.requestedQuantity &&
  (o.status !== "PARTIALLY_FILLED" || (o.filledQuantity > 0 && o.filledQuantity < o.requestedQuantity)) &&
  (o.status !== "FILLED" || o.filledQuantity === o.requestedQuantity) &&
  (o.status !== "OPEN" || o.filledQuantity === 0);
function uniqueKeys<T>(items: readonly T[], key: (item:T)=>string): boolean {
  return new Set(items.map(key)).size === items.length;
}
function samePosition(a: BrokerPosition, b: BrokerPosition): boolean {
  return a.instrument === b.instrument && a.side === b.side && a.quantity === b.quantity &&
    a.averagePrice === b.averagePrice && a.currency === b.currency;
}
function stable(value:unknown):string {if(value===null||typeof value!=="object")return JSON.stringify(value);if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";const o=value as Record<string,unknown>;return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+stable(o[k])).join(",")+"}";}
function sameSpecialistPosition(a:BrokerSpecialistPosition,b:BrokerSpecialistPosition):boolean{return a.kind===b.kind&&a.instrument===b.instrument&&a.quantity===b.quantity&&a.quoteCurrency===b.quoteCurrency&&a.averagePrice===b.averagePrice&&a.venue===b.venue&&a.observedAt===b.observedAt&&stable(a.contract)===stable(b.contract);}
function sameOrder(a: BrokerOrder, b: BrokerOrder): boolean {
  return a.clientOrderId === b.clientOrderId && a.brokerOrderId === b.brokerOrderId &&
    a.instrument === b.instrument && a.status === b.status &&
    a.requestedQuantity === b.requestedQuantity && a.filledQuantity === b.filledQuantity;
}
/** Exact, fail-closed comparison. Snapshot authentication must be performed by a trusted adapter before this function. */
export function reconcileBrokerSnapshot(expected: ExpectedBrokerState, snapshot: BrokerAccountSnapshot, now: number): ReconciliationResult {
  const reasons: string[] = [];
  const brokerOnlyPositions: string[] = [], internalOnlyPositions: string[] = [];
  const brokerOnlyOrders: string[] = [], internalOnlyOrders: string[] = [];
  const fail = (s:string) => reasons.push(s);
  if (!expected || !snapshot || typeof expected !== "object" || typeof snapshot !== "object") {
    return {status:"HALT",permitsNewExposure:false,reasons:["Missing reconciliation state"],checkedAt:finite(now)?now:0,brokerOnlyPositions,internalOnlyPositions,brokerOnlyOrders,internalOnlyOrders};
  }
  if (!snapshot.authenticated || !snapshot.provenanceId?.trim()) fail("Broker snapshot is not authenticated or provenance is missing");
  if (snapshot.brokerId !== expected.brokerId || snapshot.accountId !== expected.accountId) fail("Broker or account identity mismatch");
  if (!snapshot.snapshotId?.trim() || expected.knownSnapshotIds.includes(snapshot.snapshotId)) fail("Snapshot identifier is missing or replayed");
  if (!Number.isSafeInteger(snapshot.sequence) || snapshot.sequence <= expected.lastSequence) fail("Broker event/snapshot sequence is stale, replayed or out of order");
  if (!finite(now) || !finite(snapshot.observedAt) || !finite(snapshot.receivedAt) ||
      !finite(expected.asOf) || !finite(expected.maxAgeMs) || expected.maxAgeMs < 0 ||
      snapshot.observedAt > snapshot.receivedAt || snapshot.receivedAt > now ||
      now - snapshot.receivedAt > expected.maxAgeMs) fail("Broker snapshot timestamps are invalid or stale");
  for (const [name,value] of [["cash",snapshot.cashMinor],["equity",snapshot.equityMinor],["margin",snapshot.marginUsedMinor],["unknown order exposure",expected.unknownOrderExposureMinor]] as const) {
    if (!Number.isSafeInteger(value) || (name === "unknown order exposure" ? value < 0 : value < 0)) fail("Invalid broker " + name);
  }
  if (snapshot.currency !== expected.currency) fail("Account currency mismatch");
  const brokerSpecial=snapshot.specialistPositions??[],expectedSpecial=expected.specialistPositions??[];
  const keySpecial=(p:BrokerSpecialistPosition)=>p.venue+"|"+p.instrument;
  if(!Array.isArray(brokerSpecial)||!Array.isArray(expectedSpecial)||!uniqueKeys(brokerSpecial,keySpecial)||!uniqueKeys(expectedSpecial,keySpecial)||
    [...brokerSpecial,...expectedSpecial].some(p=>!p.instrument?.trim()||!p.venue?.trim()||!p.kind?.trim()||!Number.isFinite(p.quantity)||p.quantity===0||!Number.isFinite(p.averagePrice)||p.averagePrice<=0||!/^[A-Z]{3}$/.test(p.quoteCurrency)||!Number.isFinite(p.observedAt)||!p.contract||typeof p.contract!=="object")) fail("Invalid or duplicate specialist position records");
  const brokerSpecialMap=new Map(brokerSpecial.map(p=>[keySpecial(p),p])),expectedSpecialMap=new Map(expectedSpecial.map(p=>[keySpecial(p),p]));
  for(const [key,p] of brokerSpecialMap){const e=expectedSpecialMap.get(key);if(!e||!sameSpecialistPosition(p,e))fail("Specialist position discrepancy: "+key);}
  for(const key of expectedSpecialMap.keys())if(!brokerSpecialMap.has(key))fail("Expected specialist position missing at broker: "+key);
  if (snapshot.cashMinor !== expected.cashMinor || snapshot.equityMinor !== expected.equityMinor ||
      snapshot.marginUsedMinor !== expected.marginUsedMinor) fail("Cash, equity or margin discrepancy");
  if (!Array.isArray(snapshot.positions) || !Array.isArray(expected.positions) ||
      !Array.isArray(snapshot.orders) || !Array.isArray(expected.orders)) fail("Missing broker positions or orders");
  else {
    if (!uniqueKeys(snapshot.positions,p=>p.instrument) || !uniqueKeys(expected.positions,p=>p.instrument) ||
        !snapshot.positions.every(validPosition) || !expected.positions.every(validPosition)) fail("Invalid or duplicate position records");
    const bp = new Map(snapshot.positions.map(p=>[p.instrument,p]));
    const ep = new Map(expected.positions.map(p=>[p.instrument,p]));
    for (const [key,p] of bp) { const e=ep.get(key); if (!e) brokerOnlyPositions.push(key); else if (!samePosition(p,e)) fail("Position quantity, side, price or currency discrepancy: "+key); }
    for (const key of ep.keys()) if (!bp.has(key)) internalOnlyPositions.push(key);
    if (!uniqueKeys(snapshot.orders,o=>o.clientOrderId) || !uniqueKeys(expected.orders,o=>o.clientOrderId) ||
        !snapshot.orders.every(validOrder) || !expected.orders.every(validOrder)) fail("Invalid or duplicate order records");
    const bo = new Map(snapshot.orders.map(o=>[o.clientOrderId,o]));
    const eo = new Map(expected.orders.map(o=>[o.clientOrderId,o]));
    for (const [key,o] of bo) { const e=eo.get(key); if (!e) brokerOnlyOrders.push(key); else if (!sameOrder(o,e)) fail("Order status or fill discrepancy: "+key); }
    for (const key of eo.keys()) if (!bo.has(key)) internalOnlyOrders.push(key);
  }
  if (brokerOnlyPositions.length) fail("Unrecognised broker positions detected");
  if (internalOnlyPositions.length) fail("Expected positions missing at broker");
  if (brokerOnlyOrders.length) fail("Unrecognised broker orders detected");
  if (internalOnlyOrders.length) fail("Expected orders missing at broker");
  if (expected.unknownOrderExposureMinor > 0) fail("Unknown order outcome remains risk-counted and requires explicit resolution");
  return {status:reasons.length?"HALT":"RECONCILED",permitsNewExposure:false,reasons:[...new Set(reasons)],
    checkedAt:finite(now)?now:0,snapshotSequence:snapshot.sequence,snapshotId:snapshot.snapshotId,
    brokerOnlyPositions,internalOnlyPositions,brokerOnlyOrders,internalOnlyOrders};
}
