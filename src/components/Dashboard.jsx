import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import Sidebar from './Sidebar';
import Header from './Header';
import EmailList from './EmailList';
import EmailModal from './EmailModal';
import ComposeModal from './ComposeModal';
import { Toast, ConfirmDialog, StatsBanner, Pagination, AIResponsePanel } from './UIComponents';
import { LogOut } from 'lucide-react';

export default function Dashboard() {
  const { state, dispatch, applyFilter } = useEmail();
  const { signOut } = useGmailAPI();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { currentFilter } = state;

  // Apply filter when filter changes
  useEffect(() => {
    applyFilter();
  }, [currentFilter, state.emails, state.trashEmails]);

  const handleCompose = () => {
    dispatch({ type: 'SHOW_COMPOSE_MODAL' });
    setSidebarOpen(false);
  };

  const getFilterTitle = () => {
    const titles = {
      inbox: 'All Mail',
      unread: 'Unread',
      starred: 'Starred',
      sent: 'Sent',
      trash: 'Trash',
      important: 'Important',
      urgent: 'Urgent',
      work: 'Work',
      personal: 'Personal',
      promotions: 'Promotions',
      social: 'Social',
      updates: 'Updates',
      finance: 'Finance',
      newsletters: 'Newsletters',
      today: "Today's Emails"
    };
    return titles[currentFilter] || 'All Mail';
  };

  return (
    <div className="dashboard">
      <Sidebar 
        isOpen={sidebarOpen} 
        onClose={() => setSidebarOpen(false)}
        onCompose={handleCompose}
      />

      <main className="main-content">
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className="content-area">
          <StatsBanner />
          
          <AIResponsePanel />

          <div className="email-section">
            <div className="section-header">
              <h2 className="section-title">{getFilterTitle()}</h2>
              <button className="logout-btn" onClick={signOut}>
                <LogOut size={16} />
                Logout
              </button>
            </div>

            <EmailList />
            <Pagination />
          </div>
        </div>
      </main>

      <EmailModal />
      <ComposeModal />
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
