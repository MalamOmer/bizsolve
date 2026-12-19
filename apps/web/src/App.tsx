import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BottomNav } from './components';
import { clearSession, loadSession, type Session } from './lib/session';
import { startAutoSync } from './lib/sync';
import { Welcome } from './screens/Welcome';
import { Lock } from './screens/Lock';
import { Home } from './screens/Home';
import { Sell } from './screens/Sell';
import { Receipt } from './screens/Receipt';
import { ItemDetail, ItemForm, StockList } from './screens/Stock';
import { CustomerDetail, Debts } from './screens/Debts';
import { ExpenseForm, ExpenseList } from './screens/Expenses';
import { Reports } from './screens/Reports';
import { More } from './screens/More';

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => (session && unlocked ? startAutoSync() : undefined), [session, unlocked]);

  function logout() {
    clearSession();
    setSession(null);
    setUnlocked(false);
  }

  if (!session) return <Welcome onReady={(s) => { setSession(s); setUnlocked(true); }} />;
  if (!unlocked) return <Lock session={session} onUnlock={() => setUnlocked(true)} onLogout={logout} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sell" element={<Sell />} />
        <Route path="/receipt/:id" element={<Receipt />} />
        <Route path="/stock" element={<StockList />} />
        <Route path="/stock/new" element={<ItemForm />} />
        <Route path="/stock/:id" element={<ItemDetail />} />
        <Route path="/stock/:id/edit" element={<ItemForm />} />
        <Route path="/debts" element={<Debts />} />
        <Route path="/debts/:id" element={<CustomerDetail />} />
        <Route path="/expenses" element={<ExpenseList />} />
        <Route path="/expenses/new" element={<ExpenseForm />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/more" element={<More onLogout={logout} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </BrowserRouter>
  );
}
