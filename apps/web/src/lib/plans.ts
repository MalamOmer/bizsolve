/**
 * Kirgasolve plans. Each paid plan has everything in the plan before it.
 * A copy of apps/api/src/plans.ts, so the phone knows the plans offline. A web test checks the two match.
 */
export const PLAN_IDS = ['free', 'basic', 'super', 'premium'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const FEATURES = [
  // Free: the five everyday tools.
  'sell', 'stock', 'debts', 'expenses', 'dashboard',
  // BizBasic
  'money', 'reports', 'low_stock_alerts', 'customer_statements', 'whatsapp_reminders', 'receipt_branding', 'daily_summary', 'documents',
  // BizSuper
  'staff_roles', 'invoices', 'suppliers', 'sales_by_staff', 'wholesale_prices', 'barcode', 'import_export', 'full_reports', 'advanced_stock',
  // BizPremium
  'accountant_access', 'payroll', 'vat', 'branches', 'online_shop', 'priority_support',
] as const;
export type Feature = (typeof FEATURES)[number];

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly price in kobo. */
  price: number;
  /** Logins, the owner included. */
  logins: number;
  /** Products in the stock list. Infinity means no limit. */
  products: number;
  /** Text messages the server sends for the business each month (reminders to customers, the owner's summary). */
  texts: number;
  /** Features this plan adds to the plan before it. */
  adds: readonly Feature[];
}

export const PLANS: readonly Plan[] = [
  { id: 'free', name: 'Free', price: 0, logins: 1, products: 50, texts: 0, adds: ['sell', 'stock', 'debts', 'expenses', 'dashboard'] },
  {
    id: 'basic', name: 'BizBasic', price: 300_000, logins: 2, products: 500, texts: 30,
    adds: ['money', 'reports', 'low_stock_alerts', 'customer_statements', 'whatsapp_reminders', 'receipt_branding', 'daily_summary', 'documents'],
  },
  {
    id: 'super', name: 'BizSuper', price: 500_000, logins: 5, products: 2000, texts: 100,
    adds: ['staff_roles', 'invoices', 'suppliers', 'sales_by_staff', 'wholesale_prices', 'barcode', 'import_export', 'full_reports', 'advanced_stock'],
  },
  {
    id: 'premium', name: 'BizPremium', price: 1_000_000, logins: 10, products: Infinity, texts: 300,
    adds: ['accountant_access', 'payroll', 'vat', 'branches', 'online_shop', 'priority_support'],
  },
];

export function planOf(id: string): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0]!;
}

/** Every feature a plan has, its own and those of the plans below it. */
export function featuresOf(id: PlanId): Feature[] {
  const out: Feature[] = [];
  for (const p of PLANS) {
    out.push(...p.adds);
    if (p.id === id) break;
  }
  return out;
}

export function hasFeature(id: PlanId, feature: Feature): boolean {
  return featuresOf(id).includes(feature);
}

/** The plan in force: a paid plan whose time has run out falls back to Free. Records are never removed. */
export function effectivePlan(business: { plan?: string | null; plan_until?: number | string | null }, now = Date.now()): PlanId {
  const id = planOf(business.plan ?? 'free').id;
  if (id === 'free') return id;
  const until = business.plan_until == null ? null : Number(business.plan_until);
  return until !== null && until < now ? 'free' : id;
}

/** Words for the owner when the plan stops something, naming the plan that allows it. */
export function upgradeNote(what: string, plan: Plan): string {
  return `Move to ${plan.name} (₦${(plan.price / 100).toLocaleString('en-NG')} a month) for ${what}.`;
}

/** The cheapest plan with more of a limit than the plan given. */
export function nextPlanWith(current: PlanId, more: (p: Plan) => boolean): Plan | undefined {
  const i = PLANS.findIndex((p) => p.id === current);
  return PLANS.slice(i + 1).find(more);
}

/** The cheapest plan that has a feature, to tell the owner what to move to. */
export function planFor(feature: Feature): Plan {
  return PLANS.find((p) => p.adds.includes(feature)) ?? PLANS[PLANS.length - 1]!;
}

/** Words for each feature on the plan screen. */
export const FEATURE_LABEL: Record<Feature, string> = {
  sell: 'Quick sale with receipt',
  stock: 'Products and stock count',
  debts: 'Debt book',
  expenses: 'Expenses',
  dashboard: 'Today dashboard',
  money: 'Money accounts, cash book and shifts',
  reports: 'Profit and loss reports',
  low_stock_alerts: 'Low stock alerts',
  customer_statements: 'Customer statements, groups and credit limits',
  whatsapp_reminders: 'Debt reminders on WhatsApp',
  receipt_branding: 'Your logo on receipts',
  daily_summary: 'Daily and weekly summary',
  documents: 'Document vault',
  staff_roles: 'Staff roles, manager approval and activity log',
  invoices: 'Invoices, quotes, orders and credit notes',
  suppliers: 'Suppliers, purchase orders and returns',
  sales_by_staff: 'Sales and commission by staff',
  wholesale_prices: 'Wholesale prices',
  barcode: 'Barcode scan',
  import_export: 'Bulk import and export',
  full_reports: 'Full reports, cash flow and loans',
  advanced_stock: 'Variants, batches and expiry dates',
  accountant_access: 'Accountant access',
  payroll: 'Staff records, attendance and payroll',
  vat: 'VAT settings and summary',
  branches: 'Branches and stock transfers',
  online_shop: 'Online orders and discount codes',
  priority_support: 'Priority support',
};
