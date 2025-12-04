import React, { useState } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { isAIQuery, filterEmailsByQuery } from '../utils/helpers';
import { queryEmailsWithAI, handleLocalQuery } from '../utils/aiService';
import { CONFIG } from '../config';
import { 
  Search, Zap, RefreshCw, CheckSquare, Mail, Trash2, 
  Menu, LogOut, X
} from 'lucide-react';

export default function Header({ onMenuClick }) {
  const { state, dispatch, showToast, applyFilter } = useEmail();
  const { fetchAllEmails, markAsRead, moveToTrash } = useGmailAPI();
  
  const [searchValue, setSearchValue] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { user, selectedEmails, emails, currentFilter } = state;

  const handleSearch = async (useAI = false) => {
    const query = searchValue.trim();
    if (!query) return;

    dispatch({ type: 'SET_SEARCH_QUERY', payload: query });

    if (useAI || isAIQuery(query)) {
      // AI-powered search
      dispatch({ type: 'SET_AI_RESPONSE', payload: '<div class="ai-typing">Thinking...</div>' });
      
      try {
        const relevantEmails = filterEmailsByQuery(emails, query);
        
        if (relevantEmails.length > 0) {
          dispatch({ type: 'SET_FILTERED_EMAILS', payload: relevantEmails });
          dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(relevantEmails.length / CONFIG.EMAILS_PER_PAGE) || 1 });
          dispatch({ type: 'SET_PAGE', payload: 1 });
        }

        // Try local query first
        const localResponse = handleLocalQuery(query, emails);
        if (localResponse) {
          dispatch({ type: 'SET_AI_RESPONSE', payload: localResponse });
          return;
        }

        // Use AI API
        const aiResponse = await queryEmailsWithAI(query, relevantEmails.length > 0 ? relevantEmails : emails);
        dispatch({ type: 'SET_AI_RESPONSE', payload: aiResponse });
        
      } catch (error) {
        console.error('AI query error:', error);
        dispatch({ type: 'SET_AI_RESPONSE', payload: `<strong>Error:</strong> ${error.message}` });
      }
    } else {
      // Regular search
      applyFilter();
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchValue(value);
    dispatch({ type: 'SET_SEARCH_QUERY', payload: value });
    
    if (!value) {
      dispatch({ type: 'SET_AI_RESPONSE', payload: null });
      applyFilter();
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchAllEmails();
    setIsRefreshing(false);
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
          moveToTrash(Array.from(selectedEmails));
        }
      }
    });
  };

  return (
    <header className="header">
      <button className="mobile-menu-btn" onClick={onMenuClick}>
        <Menu size={24} />
      </button>

      <div className="search-container">
        <Search className="search-icon" size={18} />
        <input
          type="text"
          className="search-input"
          placeholder="Search emails or ask AI..."
          value={searchValue}
          onChange={handleSearchChange}
          onKeyPress={handleKeyPress}
        />
        <button 
          className="ai-search-btn"
          onClick={() => handleSearch(true)}
        >
          <Zap size={16} />
          Ask AI
        </button>
      </div>

      <div className="header-actions">
        <button 
          className={`action-btn ${isRefreshing ? 'loading' : ''}`}
          onClick={handleRefresh}
          title="Refresh"
        >
          <RefreshCw size={18} className={isRefreshing ? 'spin' : ''} />
        </button>
      </div>

      <div className="email-actions">
        <button className="action-btn" onClick={handleSelectAll} title="Select All">
          <CheckSquare size={18} />
        </button>
        <button className="action-btn" onClick={handleMarkRead} title="Mark as Read">
          <Mail size={18} />
        </button>
        <button className="action-btn" onClick={handleDelete} title="Delete">
          <Trash2 size={18} />
        </button>
      </div>

      <div className="user-section">
        {user?.picture ? (
          <img src={user.picture} alt={user.name} className="user-avatar" />
        ) : (
          <div className="user-avatar">{user?.name?.charAt(0) || 'U'}</div>
        )}
        <div className="user-info">
          <span className="user-name">{user?.name}</span>
          <span className="user-email">{user?.email}</span>
        </div>
      </div>
    </header>
  );
}
