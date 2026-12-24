import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App.jsx';
import BaristaScreen from './BaristaScreen.jsx';
import AdminScreen from './AdminScreen.jsx';
import StaffGate from './StaffGate.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />

        {/* Приховані шляхи з поточного проєкту */}
        <Route
          path="/barista-secret-portal-777"
          element={
            <StaffGate roleKey="barista" title="Вхід для баристи" pin="7777">
              <BaristaScreen />
            </StaffGate>
          }
        />
        <Route
          path="/admin-control-panel-99"
          element={
            <StaffGate roleKey="admin" title="Вхід адміністратора" pin="9999">
              <AdminScreen />
            </StaffGate>
          }
        />

        {/* Зручні локальні маршрути для перевірки */}
        <Route
          path="/barista"
          element={
            <StaffGate roleKey="barista" title="Вхід для баристи" pin="7777">
              <BaristaScreen />
            </StaffGate>
          }
        />
        <Route
          path="/admin"
          element={
            <StaffGate roleKey="admin" title="Вхід адміністратора" pin="9999">
              <AdminScreen />
            </StaffGate>
          }
        />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
