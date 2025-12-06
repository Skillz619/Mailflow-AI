import React, { useState } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { useTheme } from '../context/ThemeContext';
import { isAIQuery, filterEmailsByQuery } from '../utils/helpers';
import { queryEmailsWithAI, handleLocalQuery } from '../utils/aiService';
import { CONFIG } from '../config';
import {
  Search, Zap, Menu, LogOut, Sun, Moon, Monitor,
} from 'lucide-react';

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const MAX_AI_EMAILS = 50;

const buildEmailListHtml = (emails) => {
  const count = emails.length;
  const maxToShow = MAX_AI_EMAILS;
  const itemsHtml = emails
    .slice(0, maxToShow)
    .map(
      (e) =>
        `<li><button type="button" class="ai-email-link" data-email-id="${escapeHtml(
          e.id,
        )}"><strong>${escapeHtml(
          e.from || 'Unknown sender',
        )}</strong>: ${escapeHtml(e.subject || '(No subject)')}</button></li>`,
    )
    .join('');

  return `
    <p>Found <strong>${count}</strong> matching email${count === 1 ? '' : 's'}.</p>
    <p>Showing the first <strong>${Math.min(
      count,
      maxToShow,
    )}</strong> result${count === 1 ? '' : 's'}:</p>
    <ul>${itemsHtml}</ul>
    ${
      count > maxToShow
        ? '<p class="ai-note">Tip: Refine your search (for example, add a keyword or date) to narrow these results.</p>'
        : ''
    }
  `;
};

export default function Header({ onMenuClick }) {
  const { state, dispatch, applyFilter } = useEmail();
  const { signOut } = useGmailAPI();
  const { theme, setTheme } = useTheme();
  
  const [searchValue, setSearchValue] = useState('');

  const {
    user,
    emails,
    sentEmails,
    draftEmails,
    spamEmails,
    trashEmails,
    allEmails,
  } = state;

  const getThemeIcon = () => {
    switch (theme) {
      case 'light': return <Sun size={18} />;
      case 'dark': return <Moon size={18} />;
      default: return <Monitor size={18} />;
    }
  };

  const cycleTheme = () => {
    const themes = ['light', 'dark', 'system'];
    const currentIndex = themes.indexOf(theme);
    const nextIndex = (currentIndex + 1) % themes.length;
    setTheme(themes[nextIndex]);
  };

  const handleSearch = async (useAI = false) => {
    const query = searchValue.trim();
    if (!query) return;

    dispatch({ type: 'SET_SEARCH_QUERY', payload: query });

    const isNaturalLanguage = isAIQuery(query);

    if (useAI || isNaturalLanguage) {
      // Build a combined pool across all folders so category-based
      // searches (e.g. "urgent emails") and general queries see
      // every email, not just the inbox.
      const pools = [
        ...(emails || []),
        ...(sentEmails || []),
        ...(draftEmails || []),
        ...(spamEmails || []),
        ...(trashEmails || []),
        ...(allEmails || []),
      ];
      const seenIds = new Set();
      const allAvailableEmails = pools.filter((e) => {
        if (!e?.id) return false;
        if (seenIds.has(e.id)) return false;
        seenIds.add(e.id);
        return true;
      });
      // AI-powered search
      dispatch({ type: 'SET_AI_RESPONSE', payload: '<div class="ai-typing">Thinking...</div>' });

      try {
        const relevantEmails = filterEmailsByQuery(allAvailableEmails, query);

        // Always sync the visible list with the AI search results,
        // even if that means showing "No emails found" when there
        // are no matches.
        dispatch({ type: 'SET_FILTERED_EMAILS', payload: relevantEmails });
        dispatch({
          type: 'SET_TOTAL_PAGES',
          payload: Math.ceil(relevantEmails.length / CONFIG.EMAILS_PER_PAGE) || 1,
        });
        dispatch({ type: 'SET_PAGE', payload: 1 });

        const usedEmails =
          relevantEmails.length > 0 ? relevantEmails : allAvailableEmails;

        // If the user explicitly clicked "Ask AI" but this is not a
        // natural-language query, show a rich summary list like the
        // reference screenshot instead of calling the LLM.
        if (useAI && !isNaturalLanguage) {
          const html = buildEmailListHtml(usedEmails);
          dispatch({ type: 'SET_AI_RESPONSE', payload: html });
          return;
        }

        // Try local query first
        const localResponse = handleLocalQuery(query, allAvailableEmails);
        if (localResponse) {
          dispatch({ type: 'SET_AI_RESPONSE', payload: localResponse });
          return;
        }

        // Use AI API for true natural-language-style queries
        // Use filtered emails if available, otherwise use all emails for AI to analyze
        const emailsForAI = relevantEmails.length > 0 ? relevantEmails : allAvailableEmails.slice(0, 100);
        
        // Always call AI to get a summary, even if no specific emails match
        // This allows AI to provide helpful context about the search
        let aiResponse;
        try {
          aiResponse = await queryEmailsWithAI(query, emailsForAI);
        } catch (error) {
          console.error('AI query failed:', error);
          // Fallback: show email list even if AI fails
          if (emailsForAI.length > 0) {
            aiResponse = `<p>Found ${emailsForAI.length} email${emailsForAI.length === 1 ? '' : 's'} matching your search.</p>`;
          } else {
            aiResponse = '<p>No emails found matching your query. Try adjusting your search terms.</p>';
          }
        }
        
        // Append a clickable list of matching emails so users can
        // jump directly to a specific message from the AI panel.
        // Show filtered emails if available, otherwise show all emails analyzed
        const emailListHtml = relevantEmails.length > 0 
          ? buildEmailListHtml(relevantEmails)
          : (emailsForAI.length > 0 ? buildEmailListHtml(emailsForAI) : '');
        
        const html = `${aiResponse}${emailListHtml}`;
        dispatch({ type: 'SET_AI_RESPONSE', payload: html });
        
      } catch (error) {
        console.error('AI query error:', error);
        dispatch({ type: 'SET_AI_RESPONSE', payload: `<strong>Error:</strong> ${error.message}` });
      }
    } else {
      // Regular text search - filter emails by query
      const pools = [
        ...(emails || []),
        ...(sentEmails || []),
        ...(draftEmails || []),
        ...(spamEmails || []),
        ...(trashEmails || []),
        ...(allEmails || []),
      ];
      const seenIds = new Set();
      const allAvailableEmails = pools.filter((e) => {
        if (!e?.id) return false;
        if (seenIds.has(e.id)) return false;
        seenIds.add(e.id);
        return true;
      });
      
      // Apply text search filter
      const queryLower = query.toLowerCase();
      const filtered = allAvailableEmails.filter((e) =>
        e.subject?.toLowerCase().includes(queryLower) ||
        e.from?.toLowerCase().includes(queryLower) ||
        e.snippet?.toLowerCase().includes(queryLower) ||
        e.email?.toLowerCase().includes(queryLower)
      );
      
      // Clear AI response for regular search
      dispatch({ type: 'SET_AI_RESPONSE', payload: null });
      
      // Update filtered emails
      dispatch({ type: 'SET_FILTERED_EMAILS', payload: filtered });
      dispatch({
        type: 'SET_TOTAL_PAGES',
        payload: Math.ceil(filtered.length / CONFIG.EMAILS_PER_PAGE) || 1,
      });
      dispatch({ type: 'SET_PAGE', payload: 1 });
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
          <span>Ask AI</span>
        </button>
      </div>

      <div className="header-right">
        <button 
          className="action-btn theme-toggle" 
          onClick={cycleTheme}
          title={`Theme: ${theme}`}
        >
          {getThemeIcon()}
        </button>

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
          <button 
            className="action-btn logout-btn" 
            onClick={signOut}
            title="Logout"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
