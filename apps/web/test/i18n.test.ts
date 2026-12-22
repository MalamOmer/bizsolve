import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HA } from '../src/lib/ha';
import { t } from '../src/lib/i18n';

const blanks = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('i18n: English stays as written and blanks are filled', () => {
  assert.equal(t('Today', undefined, 'en'), 'Today');
  assert.equal(t('Today', undefined, 'ha'), 'Yau');
  assert.equal(t('{n} changes waiting to sync', { n: 3 }, 'ha'), 'Canje-canje 3 suna jiran aikawa');
  assert.equal(t('Not in the list yet', undefined, 'ha'), 'Not in the list yet');
});

test('i18n: every Hausa line keeps the same blanks as its English', () => {
  for (const [en, ha] of Object.entries(HA)) assert.equal(blanks(ha), blanks(en), en);
});

test('i18n: the everyday screens have Hausa for every sentence', () => {
  const files = ['components.tsx', 'screens/Welcome.tsx', 'screens/Lock.tsx', 'screens/Home.tsx', 'screens/Sell.tsx', 'screens/More.tsx', 'screens/Language.tsx', 'screens/Stock.tsx', 'screens/Debts.tsx', 'screens/Expenses.tsx', 'screens/Receipt.tsx', 'screens/Money.tsx', 'screens/Reports.tsx', 'screens/Invoices.tsx', 'screens/Suppliers.tsx', 'screens/Staff.tsx', 'screens/Business.tsx', 'screens/Alerts.tsx', 'screens/Statement.tsx', 'screens/Shop.tsx', 'screens/GettingStarted.tsx', 'screens/Help.tsx', 'screens/Plans.tsx', 'screens/Shift.tsx', 'screens/Activity.tsx', 'screens/Shops.tsx', 'screens/StockTools.tsx', 'screens/Delivery.tsx', 'screens/InvoiceExtras.tsx', 'screens/PurchaseOrders.tsx', 'screens/CustomerTools.tsx', 'screens/Team.tsx', 'screens/Tax.tsx', 'screens/Finance.tsx', 'screens/Platform.tsx', 'screens/Online.tsx', 'parts.tsx'];
  const missing: string[] = [];
  for (const f of files) {
    const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) {
      const key = m[1]!.replace(/\\'/g, "'");
      if (!(key in HA)) missing.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});
