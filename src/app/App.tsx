import { HashRouter, Route, Routes } from 'react-router-dom'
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

export default function App() {
  return (
    <HashRouter>
      <UpdatePrompt />
      <PinGate>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="trips" element={<Trips />} />
          <Route path="trips/new" element={<NewTrip />} />
          <Route path="trips/:id" element={<TripDetail />} />
          <Route path="products" element={<Products />} />
          <Route path="stock" element={<Stock />} />
          <Route path="customers" element={<Customers />} />
          <Route path="workers" element={<Workers />} />
          <Route path="workers/:id" element={<WorkerDetail />} />
          <Route path="cash" element={<Cash />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
      </PinGate>
    </HashRouter>
  )
}
