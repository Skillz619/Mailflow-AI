import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { getCachedEmails } from '../utils/emailCache';
import { CONFIG } from '../config';
import { 
  Mail, Inbox, Star, Send, Trash2, FileText, AlertOctagon,
  Menu, X, Plus, Edit2, Trash, Clock, Calendar
} from 'lucide-react';

const navItems = [
  { id: 'inbox', label: 'Inbox', icon: Inbox, countKey: 'inbox' },
  { id: 'highPriority', label: 'High Priority', icon: AlertOctagon, countKey: 'highPriority' },
  { id: 'starred', label: 'Starred', icon: Star, countKey: 'starred' },
  { id: 'meetings', label: 'Meetings', icon: Calendar, countKey: 'meetings' },
  { id: 'sent', label: 'Sent', icon: Send, countKey: 'sent' },
  { id: 'drafts', label: 'Drafts', icon: FileText, countKey: 'drafts' },
  { id: 'scheduled', label: 'Scheduled', icon: Clock, countKey: 'scheduled' },
  { id: 'all', label: 'All Mail', icon: Mail, countKey: 'all' },
  { id: 'spam', label: 'Spam', icon: AlertOctagon, countKey: 'spam' },
  { id: 'trash', label: 'Trash', icon: Trash2, countKey: 'trash' },
];

const defaultCategories = [
  { id: 'important', label: 'Important', color: '#ef4444' },
  { id: 'urgent', label: 'Urgent', color: '#f97316' },
  { id: 'work', label: 'Work', color: '#6366f1' },
  { id: 'personal', label: 'Personal', color: '#22c55e' },
  { id: 'promotions', label: 'Promotions', color: '#f59e0b' },
  { id: 'social', label: 'Social', color: '#ec4899' },
  { id: 'updates', label: 'Updates', color: '#06b6d4' },
  { id: 'finance', label: 'Finance', color: '#10b981' },
  { id: 'newsletters', label: 'Newsletters', color: '#8b5cf6' },
];

export default function Sidebar({ isOpen, onClose, onCompose }) {
  const { state, dispatch, showToast, updatePriorityKeywords } = useEmail();
  const { fetchEmailsByLabel, fetchFolderCounts, syncEmailsIncremental } = useGmailAPI();
  const { emails, sentEmails, draftEmails, spamEmails, trashEmails, allEmails, currentFilter, folderCounts, priorityKeywords, emailsWithScheduledMeetings } = state;

  const [customCategories, setCustomCategories] = useState([]);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('#6366f1');
  const [newPriorityKeyword, setNewPriorityKeyword] = useState('');

  // Load custom categories from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('customCategories');
    if (saved) {
      try {
        setCustomCategories(JSON.parse(saved));
      } catch (e) {
        console.error('Error loading custom categories:', e);
      }
    }
  }, []);

  const allCategories = [...defaultCategories, ...customCategories];

  const getCounts = () => {
    // Ensure arrays exist with fallback to empty arrays
    const safeEmails = emails || [];
    const safeSentEmails = sentEmails || [];
    const safeDraftEmails = draftEmails || [];
    const safeSpamEmails = spamEmails || [];
    const safeTrashEmails = trashEmails || [];
    const safeAllEmails = allEmails || [];
    
    // Get scheduled emails count
    let scheduledCount = 0;
    try {
      const scheduledEmails = JSON.parse(localStorage.getItem('scheduledEmails') || '[]');
      scheduledCount = scheduledEmails.length;
    } catch (e) {
      console.error('Error reading scheduled emails:', e);
    }
    
    const localCounts = {
      inbox: safeEmails.length,
      starred: [
        ...safeEmails.filter(e => e.starred),
        ...safeSentEmails.filter(e => e.starred),
      ].length,
      sent: safeSentEmails.length,
      drafts: safeDraftEmails.length,
      scheduled: scheduledCount,
      all: safeAllEmails.length,
      spam: safeSpamEmails.length,
      trash: safeTrashEmails.length,
      important: safeEmails.filter(e => e.categories?.includes('important')).length,
      urgent: safeEmails.filter(e => e.categories?.includes('urgent')).length,
      work: safeEmails.filter(e => e.categories?.includes('work')).length,
      personal: safeEmails.filter(e => e.categories?.includes('personal')).length,
      promotions: safeEmails.filter(e => e.categories?.includes('promotions')).length,
      social: safeEmails.filter(e => e.categories?.includes('social')).length,
      updates: safeEmails.filter(e => e.categories?.includes('updates')).length,
      finance: safeEmails.filter(e => e.categories?.includes('finance')).length,
      newsletters: safeEmails.filter(e => e.categories?.includes('newsletters')).length,
      meetings: emailsWithScheduledMeetings ? Array.from(emailsWithScheduledMeetings).filter(id => 
        safeEmails.some(e => e.id === id) || 
        safeSentEmails.some(e => e.id === id) ||
        safeAllEmails.some(e => e.id === id)
      ).length : 0,
    };

    // If we have server-side folder counts from Gmail, overlay them for the main folders.
    // However, for folders where local state is the source of truth (inbox & trash),
    // we keep the locally computed counts so they immediately reflect actions
    // like permanent delete or restore.
    if (folderCounts) {
      return {
        ...localCounts,
        ...folderCounts,
        inbox: localCounts.inbox,
        trash: localCounts.trash,
      };
    }

    return localCounts;
  };

  const counts = getCounts();

  const handleFilterChange = async (filterId) => {
    console.log('Changing filter to:', filterId);
    dispatch({ type: 'SET_FILTER', payload: filterId });
    dispatch({ type: 'SET_SEARCH_QUERY', payload: '' });
    dispatch({ type: 'SET_AI_RESPONSE', payload: null });
    
    // Skip fetching for scheduled emails, starred, and meetings (stored locally)
    if (filterId === 'scheduled' || filterId === 'starred' || filterId === 'meetings') {
      onClose?.();
      return;
    }
    
    // For inbox, load from cache first, then sync incrementally
    if (filterId === 'inbox') {
      // Always try to load from cache first (cache is module-level, always available if initialized)
      getCachedEmails('inbox', CONFIG.MAX_EMAILS_TO_FETCH)
        .then((cachedEmails) => {
          if (cachedEmails.length > 0) {
            console.log(`📦 Loading ${cachedEmails.length} emails from cache for inbox...`);
            const sorted = cachedEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
            dispatch({ type: 'SET_EMAILS', payload: sorted });
            dispatch({ type: 'SET_FILTERED_EMAILS', payload: sorted });
            dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(sorted.length / CONFIG.EMAILS_PER_PAGE) || 1 });
          }
          // Sync incrementally in background (only new emails)
          syncEmailsIncremental('inbox').catch(console.error);
        })
        .catch(() => {
          // Cache error - just sync incrementally
          syncEmailsIncremental('inbox').catch(console.error);
        });
      onClose?.();
      return;
    }
    
    // Fetch emails for specific labels if not already loaded
    const shouldFetch = 
      (filterId === 'sent' && (!sentEmails || sentEmails.length === 0)) ||
      (filterId === 'drafts' && (!draftEmails || draftEmails.length === 0)) ||
      (filterId === 'spam' && (!spamEmails || spamEmails.length === 0)) ||
      (filterId === 'all' && (!allEmails || allEmails.length === 0)) ||
      (filterId === 'trash' && (!trashEmails || trashEmails.length === 0));
    
    if (shouldFetch) {
      try {
        console.log('Fetching emails for:', filterId);
        await fetchEmailsByLabel(filterId);
        console.log('Fetch complete for:', filterId);
      } catch (error) {
        console.error('Error fetching emails:', error);
        showToast(`Error loading ${filterId} folder`, 'error');
      }
    }
    
    // Filters are recomputed automatically when currentFilter and data change.
    onClose?.();
  };

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) {
      showToast('Please enter a category name', 'error');
      return;
    }

    const newCategory = {
      id: newCategoryName.toLowerCase().replace(/\s+/g, '-'),
      label: newCategoryName,
      color: newCategoryColor,
      isCustom: true
    };

    const updated = [...customCategories, newCategory];
    setCustomCategories(updated);
    localStorage.setItem('customCategories', JSON.stringify(updated));
    
    setNewCategoryName('');
    setNewCategoryColor('#6366f1');
    setShowAddCategory(false);
    showToast(`Category "${newCategoryName}" added!`, 'success');
  };

  const handleDeleteCategory = (catId) => {
    const updated = customCategories.filter(c => c.id !== catId);
    setCustomCategories(updated);
    localStorage.setItem('customCategories', JSON.stringify(updated));
    showToast('Category removed', 'success');
  };

  const handleAddPriorityKeyword = () => {
    const value = newPriorityKeyword.trim();
    if (!value) {
      showToast('Please enter a keyword', 'error');
      return;
    }
    const next = Array.from(new Set([...(priorityKeywords || []), value]));
    updatePriorityKeywords(next);
    setNewPriorityKeyword('');
    showToast(`Keyword "${value}" will now be treated as high priority.`, 'success');
  };

  const handleRemovePriorityKeyword = (kw) => {
    const next = (priorityKeywords || []).filter((k) => k !== kw);
    updatePriorityKeywords(next);
    showToast(`Removed priority keyword "${kw}".`, 'success');
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div 
          className="sidebar-overlay"
          onClick={onClose}
        />
      )}
      
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="logo">
            <Mail size={24} />
            <span>Mailflow</span>
          </div>
          <button className="mobile-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <button className="compose-btn" onClick={onCompose}>
          <span className="compose-icon">+</span>
          <span>Compose</span>
        </button>

        <nav className="nav-section">
          <div className="nav-section-title">Folders</div>
          {navItems.map(item => (
            <div
              key={item.id}
              className={`nav-item ${currentFilter === item.id ? 'active' : ''}`}
              onClick={() => handleFilterChange(item.id)}
            >
              <item.icon size={18} />
              <span className="nav-item-text">{item.label}</span>
              {item.countKey && typeof counts[item.countKey] === 'number' && (
                <span className="nav-item-count">{counts[item.countKey]}</span>
              )}
            </div>
          ))}
        </nav>

        <nav className="nav-section">
          <div className="nav-section-header">
            <div className="nav-section-title">AI Categories</div>
            <button 
              className="add-category-btn"
              onClick={() => setShowAddCategory(!showAddCategory)}
              title="Add Custom Category"
            >
              <Plus size={16} />
            </button>
          </div>

          {showAddCategory && (
            <div className="add-category-form">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Category name..."
                className="category-name-input"
                onKeyPress={(e) => e.key === 'Enter' && handleAddCategory()}
              />
              <input
                type="color"
                value={newCategoryColor}
                onChange={(e) => setNewCategoryColor(e.target.value)}
                className="category-color-input"
              />
              <button 
                className="save-category-btn"
                onClick={handleAddCategory}
              >
                Add
              </button>
            </div>
          )}

          {allCategories.map(cat => (
            <div
              key={cat.id}
              className={`nav-item ${currentFilter === cat.id ? 'active' : ''}`}
              onClick={() => handleFilterChange(cat.id)}
            >
              <span 
                className="category-dot" 
                style={{ background: cat.color }}
              />
              <span className="nav-item-text">{cat.label}</span>
              {counts[cat.id] > 0 && (
                <span className="nav-item-count">{counts[cat.id]}</span>
              )}
              {cat.isCustom && (
                <button
                  className="delete-category-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteCategory(cat.id);
                  }}
                  title="Delete category"
                >
                  <Trash size={14} />
                </button>
              )}
            </div>
          ))}
        </nav>

        <nav className="nav-section">
          <div className="nav-section-title">Priority Keywords</div>
          <div className="priority-keywords">
            <div className="priority-keywords-list">
              {(priorityKeywords || []).length === 0 && (
                <span className="priority-keywords-empty">
                  No custom keywords yet. Add a word or phrase to always treat matching emails as high priority.
                </span>
              )}
              {(priorityKeywords || []).map((kw) => (
                <button
                  key={kw}
                  className="priority-keyword-chip"
                  type="button"
                  onClick={() => handleRemovePriorityKeyword(kw)}
                  title="Click to remove keyword"
                >
                  <span>{kw}</span>
                  <span className="priority-keyword-remove">×</span>
                </button>
              ))}
            </div>
            <div className="priority-keyword-input-row">
              <input
                type="text"
                className="priority-keyword-input"
                placeholder='e.g. "urgent payment", "Project X"'
                value={newPriorityKeyword}
                onChange={(e) => setNewPriorityKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPriorityKeyword();
                  }
                }}
              />
              <button
                type="button"
                className="priority-keyword-add-btn"
                onClick={handleAddPriorityKeyword}
              >
                Add
              </button>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
}
