import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import Dashboard from '../features/dashboard/Dashboard'
import Products from '../features/products/Products'
import Stock from '../features/stock/Stock'
import Trips from '../features/trips/Trips'
import NewTrip from '../features/trips/NewTrip'
import TripDetail from '../features/trips/TripDetail'
import Customers from '../features/customers/Customers'
import Workers from '../features/workers/Workers'
import WorkerDetail from '../features/workers/WorkerDetail'
import Cash from '../features/cash/Cash'
import SettingsPage from '../features/settings/Settings'
import Reports from '../features/reports/Reports'
import PinGate from '../components/PinGate'
import UpdatePrompt from '../components/UpdatePrompt'
import AuthGate from '../components/AuthGate'
import { useRole } from '../lib/auth'

/** Pages only the admin may open; a seller is sent to the trips. */
function AdminOnly({ children }: { children: ReactNode }) {
  return useRole() === 'admin' ? <>{children}</> : <Navigate to="/trips" replace />
}

export default function App() {
  return (
    <HashRouter>
      <UpdatePrompt />
      <AuthGate>
      <PinGate>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<AdminOnly><Dashboard /></AdminOnly>} />
          <Route path="trips" element={<Trips />} />
          <Route path="trips/new" element={<NewTrip />} />
          <Route path="trips/:id" element={<TripDetail />} />
          <Route path="products" element={<Products />} />
          <Route path="stock" element={<AdminOnly><Stock /></AdminOnly>} />
          <Route path="customers" element={<Customers />} />
          <Route path="workers" element={<AdminOnly><Workers /></AdminOnly>} />
          <Route path="workers/:id" element={<AdminOnly><WorkerDetail /></AdminOnly>} />
          <Route path="cash" element={<AdminOnly><Cash /></AdminOnly>} />
          <Route path="reports" element={<AdminOnly><Reports /></AdminOnly>} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<AdminOnly><Dashboard /></AdminOnly>} />
        </Route>
      </Routes>
      </PinGate>
      </AuthGate>
    </HashRouter>
  )
}
