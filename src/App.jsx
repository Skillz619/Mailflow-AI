import React from 'react';
import { EmailProvider, useEmail } from './context/EmailContext';
import LoginPage from './components/LoginPage';
import Dashboard from './components/Dashboard';
import './styles/main.css';

function AppContent() {
  const { state } = useEmail();
  const { isAuthenticated } = state;

  return isAuthenticated ? <Dashboard /> : <LoginPage />;
}

export default function App() {
  return (
    <EmailProvider>
      <AppContent />
    </EmailProvider>
  );
}
