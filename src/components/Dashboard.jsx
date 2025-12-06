import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { CONFIG } from '../config';
import Sidebar from './Sidebar';
import Header from './Header';
import EmailList from './EmailList';
import ScheduledEmailsList from './ScheduledEmailsList';
import EmailModal from './EmailModal';
import ComposeModal from './ComposeModal';
import EmailScheduler from './EmailScheduler';
import { Toast, ConfirmDialog, StatsBanner, Pagination, AIResponsePanel } from './UIComponents';
import { RefreshCw, CheckSquare, Mail, Trash2, ChevronDown } from 'lucide-react';

export default function Dashboard() {
  const { state, dispatch, showToast, applyFilter } = useEmail();
  const { loadInboxEmails, markAsRead, moveToTrash, permanentlyDelete, syncEmailsIncremental } = useGmailAPI();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [priorityDropdownOpen, setPriorityDropdownOpen] = useState(false);

  const { currentFilter, selectedEmails, priorityFilter } = state;

  // Apply filter when filter changes
  useEffect(() => {
    applyFilter();
  }, [currentFilter, state.emails, state.sentEmails, state.draftEmails, state.spamEmails, state.trashEmails, state.allEmails, state.priorityFilter, applyFilter]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (priorityDropdownOpen && !event.target.closest('.priority-filter-dropdown')) {
        setPriorityDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [priorityDropdownOpen]);

  const handleCompose = () => {
    dispatch({ type: 'SHOW_COMPOSE_MODAL' });
    setSidebarOpen(false);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      // Use incremental sync for faster refresh
      if (state.currentFilter === 'inbox') {
        await syncEmailsIncremental('inbox');
      } else {
        // For other folders, sync incrementally
        const folderMap = {
          sent: 'sent',
          spam: 'spam',
          trash: 'trash',
          drafts: 'drafts',
          all: 'all',
        };
        const folder = folderMap[state.currentFilter];
        if (folder) {
          await syncEmailsIncremental(folder);
        } else {
          // For other filters, just reload from cache if available
          await loadInboxEmails(false);
        }
      }
    } catch (error) {
      console.error('Refresh error:', error);
      // On error, try to load from cache
      await loadInboxEmails(false);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectAll = () => {
    const currentPageEmails = state.filteredEmails.slice(
      (state.currentPage - 1) * CONFIG.EMAILS_PER_PAGE,
      state.currentPage * CONFIG.EMAILS_PER_PAGE
    );
    const allIds = currentPageEmails.map(e => e.id);
    
    if (selectedEmails.size === allIds.length) {
      dispatch({ type: 'CLEAR_SELECTION' });
    } else {
      dispatch({ type: 'SELECT_ALL_EMAILS', payload: allIds });
    }
  };

  const handleMarkRead = () => {
    if (selectedEmails.size === 0) {
      showToast('No emails selected', 'info');
      return;
    }
    markAsRead(Array.from(selectedEmails));
    dispatch({ type: 'CLEAR_SELECTION' });
  };

  const handleDelete = () => {
    if (selectedEmails.size === 0) {
      showToast('No emails selected', 'info');
      return;
    }
    
    const isTrash = currentFilter === 'trash';
    
    dispatch({
      type: 'SHOW_CONFIRM_DIALOG',
      payload: {
        title: isTrash ? 'Permanently Delete?' : 'Move to Trash?',
        message: isTrash 
          ? `Permanently delete ${selectedEmails.size} emails? This cannot be undone.`
          : `Move ${selectedEmails.size} emails to trash?`,
        onConfirm: () => {
          if (isTrash) {
            // In Trash view, delete should permanently remove the emails
            permanentlyDelete(Array.from(selectedEmails));
          } else {
            // In all other views, move selected emails to Trash
            moveToTrash(Array.from(selectedEmails));
          }
        },
      }
    });
  };

  const handlePriorityFilterChange = (priority) => {
    dispatch({ type: 'SET_PRIORITY_FILTER', payload: priority });
    setPriorityDropdownOpen(false);
    applyFilter();
  };

  const getFilterTitle = () => {
    const titles = {
      inbox: 'Inbox',
      highPriority: 'High Priority',
      all: 'All Mail',
      starred: 'Starred',
      sent: 'Sent',
      drafts: 'Drafts',
      scheduled: 'Scheduled',
      spam: 'Spam',
      trash: 'Trash',
      unread: 'Unread',
      today: "Today's Emails",
      important: 'Important',
      urgent: 'Urgent',
      work: 'Work',
      personal: 'Personal',
      promotions: 'Promotions',
      social: 'Social',
      updates: 'Updates',
      finance: 'Finance',
      newsletters: 'Newsletters'
    };
    return titles[currentFilter] || 'Inbox';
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
              
              <div className="section-actions">
                <div className="priority-filter-dropdown">
                  <button
                    className={`action-btn priority-filter-btn ${priorityFilter ? 'active' : ''}`}
                    onClick={() => setPriorityDropdownOpen(!priorityDropdownOpen)}
                    title="Filter by Priority"
                  >
                    <span>{priorityFilter ? `Priority: ${priorityFilter.charAt(0).toUpperCase() + priorityFilter.slice(1)}` : 'All Priorities'}</span>
                    <ChevronDown size={16} className={priorityDropdownOpen ? 'rotate' : ''} />
                  </button>
                  {priorityDropdownOpen && (
                    <div className="priority-dropdown-menu">
                      <button
                        className={`priority-dropdown-item ${!priorityFilter ? 'active' : ''}`}
                        onClick={() => handlePriorityFilterChange(null)}
                      >
                        All Priorities
                      </button>
                      <button
                        className={`priority-dropdown-item ${priorityFilter === 'high' ? 'active' : ''}`}
                        onClick={() => handlePriorityFilterChange('high')}
                      >
                        High Priority
                      </button>
                      <button
                        className={`priority-dropdown-item ${priorityFilter === 'medium' ? 'active' : ''}`}
                        onClick={() => handlePriorityFilterChange('medium')}
                      >
                        Medium Priority
                      </button>
                      <button
                        className={`priority-dropdown-item ${priorityFilter === 'low' ? 'active' : ''}`}
                        onClick={() => handlePriorityFilterChange('low')}
                      >
                        Low Priority
                      </button>
                    </div>
                  )}
                </div>
                <button 
                  className={`action-btn ${isRefreshing ? 'loading' : ''}`}
                  onClick={handleRefresh}
                  title="Refresh"
                >
                  <RefreshCw size={18} className={isRefreshing ? 'spin' : ''} />
                </button>
                <button 
                  className="action-btn" 
                  onClick={handleSelectAll} 
                  title="Select All"
                >
                  <CheckSquare size={18} />
                </button>
                <button 
                  className="action-btn" 
                  onClick={handleMarkRead} 
                  title="Mark as Read"
                >
                  <Mail size={18} />
                </button>
                <button 
                  className="action-btn" 
                  onClick={handleDelete} 
                  title="Delete"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            {currentFilter === 'scheduled' ? (
              <ScheduledEmailsList />
            ) : (
              <>
                <EmailList />
                <Pagination />
              </>
            )}
          </div>
        </div>
      </main>

      <EmailModal />
      <ComposeModal />
      <EmailScheduler />
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
