import React from 'react';
import { EmailProvider, useEmail } from './context/EmailContext';
import { ThemeProvider } from './context/ThemeContext';
import LoginPage from './components/LoginPage';
import Dashboard from './components/Dashboard';
import './styles/main.css';

function AppContent() {
  const { state } = useEmail();
  const { isAuthenticated } = state || { isAuthenticated: false };

  return isAuthenticated ? <Dashboard /> : <LoginPage />;
}

export default function App() {
  return (
    <ThemeProvider>
      <EmailProvider>
        <AppContent />
      </EmailProvider>
    </ThemeProvider>
  );
}
