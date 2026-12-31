export const POOL: '$pool';
export class LedgerValidationError extends Error {}
export type MemberId = string;
export type Holder = string;
export type MinorUnits = number;
export type ShareWeights = Record<MemberId, number>;
export interface ProjectConfig { id: string; revenueShares: ShareWeights; expenseShares: ShareWeights }
interface BaseEvent { id: string; projectId: string; amount: MinorUnits }
export type LedgerEvent =
  | BaseEvent & { kind: 'operating-income' | 'operating-expense'; holder: Holder }
  | BaseEvent & { kind: 'operating-transfer'; from: Holder; to: Holder }
  | BaseEvent & { kind: 'restricted-receipt' | 'restricted-payment'; holder: Holder; fundId: string }
  | BaseEvent & { kind: 'restricted-transfer'; from: Holder; to: Holder; fundId: string };
export interface LedgerInput { currency: string; members: MemberId[]; projects: ProjectConfig[]; events: LedgerEvent[] }
export interface MemberPosition { memberId: MemberId; allocatedIncome: MinorUnits; allocatedExpense: MinorUnits; entitlement: MinorUnits; operatingCustody: MinorUnits; settlementDue: MinorUnits; restrictedCustody: MinorUnits }
export interface FundReport { fundId: string; received: MinorUnits; spent: MinorUnits; balance: MinorUnits; holdings: Array<{holder: Holder; balance: MinorUnits}> }
export interface ProjectReport { projectId: string; operatingRevenue: MinorUnits; operatingExpense: MinorUnits; operatingNet: MinorUnits; operatingPoolCash: MinorUnits; restrictedBalance: MinorUnits; restrictedPoolCash: MinorUnits; restrictedFunds: FundReport[]; members: MemberPosition[] }
export interface LedgerReport { currency: string; eventCount: number; operatingRevenue: MinorUnits; operatingExpense: MinorUnits; operatingNet: MinorUnits; operatingPoolCash: MinorUnits; restrictedBalance: MinorUnits; members: MemberPosition[]; projects: ProjectReport[] }
export function allocateMinorUnits(total: MinorUnits, weights: ShareWeights): Record<MemberId, MinorUnits>;
export function buildLedgerReport(input: LedgerInput): LedgerReport;
