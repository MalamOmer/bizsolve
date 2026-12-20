import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BottomNav, Need, Sidebar } from './components';
import { clearSession, loadSession, type Session } from './lib/session';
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
    window.addEventListener('bizsolve:signed-out', signedOut);
    window.addEventListener('bizsolve:role-changed', roleChanged);
    return () => {
      window.removeEventListener('bizsolve:signed-out', signedOut);
      window.removeEventListener('bizsolve:role-changed', roleChanged);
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
  if (!unlocked) return <Lock session={session} onUnlock={() => setUnlocked(true)} onLogout={logout} />;

  return (
    <BrowserRouter key={`${session.user.role}-${session.business.plan ?? "free"}`}>
      <div className="shell">
      <Sidebar />
      <div className="main">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sell" element={<Need permission="sell"><Sell /></Need>} />
        <Route path="/receipt/:id" element={<Receipt />} />
        <Route path="/receipt/:id/return" element={<Need permission="discount"><ReturnForm /></Need>} />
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
