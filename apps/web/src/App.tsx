import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BottomNav, Need, Sidebar } from './components';
import { clearSession, loadSession, readOnly, type Session } from './lib/session';
import { startAutoSync } from './lib/sync';
import { Welcome } from './screens/Welcome';
import { Lock } from './screens/Lock';
import { Home } from './screens/Home';
import { Sell } from './screens/Sell';
import { Receipt, ReturnForm } from './screens/Receipt';
import { ItemDetail, ItemForm, StockImport, StockList } from './screens/Stock';
import { CustomerDetail, Debts } from './screens/Debts';
import { ExpenseForm, ExpenseList } from './screens/Expenses';
import { Reports } from './screens/Reports';
import { Plans } from './screens/Plans';
import { More } from './screens/More';
import { Staff } from './screens/Staff';
import { PurchaseDetail, PurchaseForm, SupplierDetail, SupplierList } from './screens/Suppliers';
import { InvoiceForm, InvoiceList, InvoiceView } from './screens/Invoices';
import { Statement } from './screens/Statement';
import { BusinessDetails } from './screens/Business';
import { Help } from './screens/Help';
import { Privacy } from './screens/Privacy';
import { Admin } from './screens/Admin';
import { ShopPage } from './screens/Shop';
import { AlertNotifier, Alerts } from './screens/Alerts';
import { AccountForm, CashBookScreen, MoneyHome, MoneyMoveForm } from './screens/Money';
import { Language } from './screens/Language';
import { InvoiceOnline } from './screens/InvoiceOnline';
import { ShiftScreen } from './screens/Shift';
import { Activity } from './screens/Activity';
import { Shops } from './screens/Shops';
import { Expiry, Labels, StockCount, Transfers } from './screens/StockTools';
import { DeliveryNote } from './screens/Delivery';
import { StaffPay, Team } from './screens/Team';
import { Documents, Vat } from './screens/Tax';
import { CashFlow, Insights, LoanReady, Loans } from './screens/Finance';
import { Branches, Hardware, Learn, SupportAccess } from './screens/Platform';
import { DiscountCodes, Marketing, OnlineOrders } from './screens/Online';
import { BulkMessage, Groups } from './screens/CustomerTools';
import { CreditNoteForm, CreditNotes } from './screens/InvoiceExtras';
import { PurchaseOrderForm, PurchaseOrders, PurchaseOrderView, PurchaseReturnForm } from './screens/PurchaseOrders';

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => (session && unlocked ? startAutoSync() : undefined), [session, unlocked]);

  function logout() {
    clearSession();
    setSession(null);
    setUnlocked(false);
  }

  // The server switched this login off, or the owner changed this person's role. Keep the screen in step.
  useEffect(() => {
    // Records stay on the phone, so anything not yet sent goes up after the next log in.
    const signedOut = () => logout();
    const roleChanged = () => setSession(loadSession());
    // Another shop or another person took over this phone, after typing their PIN.
    const switched = () => { setSession(loadSession()); setUnlocked(true); };
    window.addEventListener('bizsolve:signed-out', signedOut);
    window.addEventListener('bizsolve:role-changed', roleChanged);
    window.addEventListener('bizsolve:switched', switched);
    return () => {
      window.removeEventListener('bizsolve:signed-out', signedOut);
      window.removeEventListener('bizsolve:role-changed', roleChanged);
      window.removeEventListener('bizsolve:switched', switched);
    };
  }, []);

  // The Kirgasolve team's console sits outside any business login.
  if (window.location.pathname.startsWith('/admin')) return <Admin />;
  // A business's public WhatsApp catalogue, for its customers. No login.
  const shop = window.location.pathname.match(/^\/shop\/([A-Za-z0-9-]{1,40})\/?$/);
  if (shop) return <ShopPage slug={shop[1]!} />;
  // The online copy of an invoice or quote, for the customer. No login.
  const online = window.location.pathname.match(/^\/i\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
  if (online) return <InvoiceOnline businessId={online[1]!} invoiceId={online[2]!} />;
  if (!session) return <Welcome onReady={(s) => { setSession(s); setUnlocked(true); }} />;
  if (!unlocked) return <Lock session={session} onUnlock={() => setUnlocked(true)} onLogout={logout} onSwitched={() => { setSession(loadSession()); setUnlocked(true); }} />;

  return (
    <BrowserRouter key={`${session.business.id}-${session.user.id}-${session.user.role}-${session.business.plan ?? "free"}`}>
      <div className="shell">
      <Sidebar />
      <div className="main">
      {readOnly(session) && <p className="notice readonly-bar no-print">You are signed in as the accountant. You can look at every record and report, but not change them.</p>}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sell" element={<Need permission="sell"><Sell /></Need>} />
        <Route path="/receipt/:id" element={<Receipt />} />
        <Route path="/receipt/:id/return" element={<Need permission="sell"><ReturnForm /></Need>} />
        <Route path="/receipt/:id/delivery" element={<DeliveryNote from="sale" />} />
        <Route path="/shift" element={<Need permission="shift" feature="money"><ShiftScreen /></Need>} />
        <Route path="/activity" element={<Need permission="activity" feature="staff_roles"><Activity /></Need>} />
        <Route path="/shops" element={<Shops />} />
        <Route path="/stock/count" element={<Need permission="stock.count"><StockCount /></Need>} />
        <Route path="/stock/labels" element={<Need permission="stock.edit" feature="barcode"><Labels /></Need>} />
        <Route path="/stock/expiry" element={<Need permission="stock.edit" feature="advanced_stock"><Expiry /></Need>} />
        <Route path="/transfers" element={<Need permission="branches" feature="branches"><Transfers /></Need>} />
        <Route path="/purchase-orders" element={<Need permission="suppliers" feature="suppliers"><PurchaseOrders /></Need>} />
        <Route path="/purchase-orders/new" element={<Need permission="suppliers" feature="suppliers"><PurchaseOrderForm /></Need>} />
        <Route path="/purchase-orders/:id" element={<Need permission="suppliers" feature="suppliers"><PurchaseOrderView /></Need>} />
        <Route path="/suppliers/:id/return" element={<Need permission="suppliers" feature="suppliers"><PurchaseReturnForm /></Need>} />
        <Route path="/customers/groups" element={<Need permission="discount" feature="customer_statements"><Groups /></Need>} />
        <Route path="/customers/message" element={<Need permission="discount" feature="customer_statements"><BulkMessage /></Need>} />
        <Route path="/branches" element={<Need permission="branches" feature="branches"><Branches /></Need>} />
        <Route path="/support-access" element={<Need permission="settings"><SupportAccess /></Need>} />
        <Route path="/hardware" element={<Need permission="sell"><Hardware /></Need>} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/online-orders" element={<Need permission="online" feature="online_shop"><OnlineOrders /></Need>} />
        <Route path="/discount-codes" element={<Need permission="discount" feature="online_shop"><DiscountCodes /></Need>} />
        <Route path="/marketing" element={<Marketing />} />
        <Route path="/vat" element={<Need permission="reports" feature="vat"><Vat /></Need>} />
        <Route path="/documents" element={<Need permission="documents" feature="documents"><Documents /></Need>} />
        <Route path="/loans" element={<Need permission="loans" feature="full_reports"><Loans /></Need>} />
        <Route path="/cash-flow" element={<Need permission="money" feature="full_reports"><CashFlow /></Need>} />
        <Route path="/loan-ready" element={<Need permission="profit" feature="full_reports"><LoanReady /></Need>} />
        <Route path="/insights" element={<Need permission="reports" feature="full_reports"><Insights /></Need>} />
        <Route path="/team" element={<Need permission="attendance" feature="payroll"><Team /></Need>} />
        <Route path="/staff-pay/:id" element={<Need permission="payroll" feature="payroll"><StaffPay /></Need>} />
        <Route path="/credit-notes" element={<Need permission="invoices" feature="invoices"><CreditNotes /></Need>} />
        <Route path="/credit-notes/new" element={<Need permission="invoices" feature="invoices"><CreditNoteForm /></Need>} />
        <Route path="/invoices/:id/delivery" element={<Need permission="invoices" feature="invoices"><DeliveryNote from="invoice" /></Need>} />
        <Route path="/stock" element={<StockList />} />
        <Route path="/stock/import" element={<Need permission="stock.edit"><StockImport /></Need>} />
        <Route path="/stock/new" element={<Need permission="stock.edit"><ItemForm /></Need>} />
        <Route path="/stock/:id" element={<ItemDetail />} />
        <Route path="/stock/:id/edit" element={<Need permission="stock.edit"><ItemForm /></Need>} />
        <Route path="/debts" element={<Need permission="debts"><Debts /></Need>} />
        <Route path="/debts/:id" element={<Need permission="debts"><CustomerDetail /></Need>} />
        <Route path="/expenses" element={<Need permission="expenses"><ExpenseList /></Need>} />
        <Route path="/expenses/new" element={<Need permission="expenses"><ExpenseForm /></Need>} />
        <Route path="/reports" element={<Need permission="reports" feature="reports"><Reports /></Need>} />
        <Route path="/plan" element={<Plans />} />
        <Route path="/money" element={<Need permission="money" feature="money"><MoneyHome /></Need>} />
        <Route path="/money/book/:id" element={<Need permission="money" feature="money"><CashBookScreen /></Need>} />
        <Route path="/money/move/:kind" element={<Need permission="money" feature="money"><MoneyMoveForm /></Need>} />
        <Route path="/money/account/new" element={<Need permission="money" feature="money"><AccountForm /></Need>} />
        <Route path="/money/account/:id" element={<Need permission="money" feature="money"><AccountForm /></Need>} />
        <Route path="/suppliers" element={<Need permission="suppliers" feature="suppliers"><SupplierList /></Need>} />
        <Route path="/suppliers/:id" element={<Need permission="suppliers" feature="suppliers"><SupplierDetail /></Need>} />
        <Route path="/purchases/new" element={<Need permission="suppliers" feature="suppliers"><PurchaseForm /></Need>} />
        <Route path="/purchases/:id" element={<Need permission="suppliers" feature="suppliers"><PurchaseDetail /></Need>} />
        <Route path="/invoices" element={<Need permission="invoices" feature="invoices"><InvoiceList /></Need>} />
        <Route path="/invoices/new" element={<Need permission="invoices" feature="invoices"><InvoiceForm /></Need>} />
        <Route path="/invoices/:id" element={<Need permission="invoices" feature="invoices"><InvoiceView /></Need>} />
        <Route path="/invoices/:id/edit" element={<Need permission="invoices" feature="invoices"><InvoiceForm /></Need>} />
        <Route path="/customers/:id/statement" element={<Need permission="debts" feature="customer_statements"><Statement /></Need>} />
        <Route path="/business" element={<Need permission="settings"><BusinessDetails /></Need>} />
        <Route path="/staff" element={<Need permission="staff"><Staff /></Need>} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/help" element={<Help />} />
        <Route path="/language" element={<Language />} />
        <Route path="/privacy" element={<Privacy onDeleted={logout} />} />
        <Route path="/more" element={<More onLogout={logout} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </div>
      </div>
      <BottomNav />
      <AlertNotifier />
    </BrowserRouter>
  );
}
