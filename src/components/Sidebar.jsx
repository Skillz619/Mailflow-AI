import React from 'react';
import { useEmail } from '../context/EmailContext';
import { 
  Mail, Inbox, Star, Send, Trash2, AlertCircle, Briefcase, 
  User, Tag, Users, Bell, DollarSign, Newspaper, AlertTriangle,
  Menu, X
} from 'lucide-react';

const navItems = [
  { id: 'inbox', label: 'All Mail', icon: Inbox, countKey: 'inbox' },
  { id: 'unread', label: 'Unread', icon: Mail, countKey: 'unread' },
  { id: 'starred', label: 'Starred', icon: Star, countKey: 'starred' },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'trash', label: 'Trash', icon: Trash2, countKey: 'trash' },
];

const categories = [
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
  const { state, dispatch, applyFilter } = useEmail();
  const { emails, trashEmails, currentFilter } = state;

  const getCounts = () => {
    return {
      inbox: emails.length,
      unread: emails.filter(e => e.unread).length,
      starred: emails.filter(e => e.starred).length,
      trash: trashEmails.length,
      important: emails.filter(e => e.categories?.includes('important')).length,
      urgent: emails.filter(e => e.categories?.includes('urgent')).length,
      work: emails.filter(e => e.categories?.includes('work')).length,
      personal: emails.filter(e => e.categories?.includes('personal')).length,
      promotions: emails.filter(e => e.categories?.includes('promotions')).length,
      social: emails.filter(e => e.categories?.includes('social')).length,
      updates: emails.filter(e => e.categories?.includes('updates')).length,
      finance: emails.filter(e => e.categories?.includes('finance')).length,
      newsletters: emails.filter(e => e.categories?.includes('newsletters')).length,
    };
  };

  const counts = getCounts();

  const handleFilterChange = (filterId) => {
    dispatch({ type: 'SET_FILTER', payload: filterId });
    dispatch({ type: 'SET_SEARCH_QUERY', payload: '' });
    dispatch({ type: 'SET_AI_RESPONSE', payload: null });
    setTimeout(applyFilter, 0);
    onClose?.();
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
              {item.countKey && counts[item.countKey] > 0 && (
                <span className="nav-item-count">{counts[item.countKey]}</span>
              )}
            </div>
          ))}
        </nav>

        <nav className="nav-section">
          <div className="nav-section-title">AI Categories</div>
          {categories.map(cat => (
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
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
