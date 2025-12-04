import React from 'react';
import { useEmail } from '../context/EmailContext';
import { CONFIG } from '../config';
import { CheckCircle, XCircle, AlertCircle, X, ChevronLeft, ChevronRight, AlertTriangle, Mail, Calendar } from 'lucide-react';

// Toast Component
export function Toast() {
  const { state, dispatch } = useEmail();
  const { toast } = state;

  if (!toast) return null;

  const icons = {
    success: <CheckCircle size={18} />,
    error: <XCircle size={18} />,
    info: <AlertCircle size={18} />
  };

  return (
    <div className={`toast ${toast.type}`}>
      <span className="toast-icon">{icons[toast.type]}</span>
      <span className="toast-message">{toast.message}</span>
      <button 
        className="toast-close"
        onClick={() => dispatch({ type: 'HIDE_TOAST' })}
      >
        <X size={14} />
      </button>
    </div>
  );
}

// Confirm Dialog Component
export function ConfirmDialog() {
  const { state, dispatch } = useEmail();
  const { showConfirmDialog, confirmDialogConfig } = state;

  if (!showConfirmDialog || !confirmDialogConfig) return null;

  const handleConfirm = () => {
    confirmDialogConfig.onConfirm?.();
    dispatch({ type: 'HIDE_CONFIRM_DIALOG' });
  };

  const handleCancel = () => {
    dispatch({ type: 'HIDE_CONFIRM_DIALOG' });
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      handleCancel();
    }
  };

  return (
    <div className="confirm-dialog-overlay active" onClick={handleOverlayClick}>
      <div className="confirm-dialog">
        <div className="confirm-icon">
          <AlertCircle size={24} />
        </div>
        <h3>{confirmDialogConfig.title}</h3>
        <p>{confirmDialogConfig.message}</p>
        <div className="confirm-actions">
          <button className="confirm-cancel" onClick={handleCancel}>
            Cancel
          </button>
          <button className="confirm-ok" onClick={handleConfirm}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

// Stats Banner Component
export function StatsBanner() {
  const { state, dispatch, applyFilter } = useEmail();
  const { emails } = state;

  const today = new Date().toDateString();
  const stats = {
    urgent: emails.filter(e => e.categories?.includes('urgent')).length,
    unread: emails.filter(e => e.unread).length,
    today: emails.filter(e => new Date(e.date).toDateString() === today).length
  };

  const handleStatClick = (filter) => {
    dispatch({ type: 'SET_FILTER', payload: filter });
    setTimeout(applyFilter, 0);
  };

  return (
    <div className="stats-banner">
      <div 
        className="stat-card urgent"
        onClick={() => handleStatClick('urgent')}
      >
        <div className="stat-icon">
          <AlertTriangle size={20} />
        </div>
        <div className="stat-content">
          <span className="stat-value">{stats.urgent}</span>
          <span className="stat-label">URGENT</span>
        </div>
      </div>
      
      <div 
        className="stat-card unread"
        onClick={() => handleStatClick('unread')}
      >
        <div className="stat-icon">
          <Mail size={20} />
        </div>
        <div className="stat-content">
          <span className="stat-value">{stats.unread}</span>
          <span className="stat-label">UNREAD</span>
        </div>
      </div>
      
      <div 
        className="stat-card today"
        onClick={() => handleStatClick('today')}
      >
        <div className="stat-icon">
          <Calendar size={20} />
        </div>
        <div className="stat-content">
          <span className="stat-value">{stats.today}</span>
          <span className="stat-label">TODAY</span>
        </div>
      </div>
    </div>
  );
}

// Pagination Component
export function Pagination() {
  const { state, dispatch } = useEmail();
  const { currentPage, totalPages, filteredEmails } = state;

  if (filteredEmails.length === 0) return null;

  const handlePrev = () => {
    if (currentPage > 1) {
      dispatch({ type: 'SET_PAGE', payload: currentPage - 1 });
    }
  };

  const handleNext = () => {
    if (currentPage < totalPages) {
      dispatch({ type: 'SET_PAGE', payload: currentPage + 1 });
    }
  };

  return (
    <div className="pagination">
      <button 
        className="pagination-btn"
        onClick={handlePrev}
        disabled={currentPage <= 1}
      >
        <ChevronLeft size={18} />
      </button>
      <span className="pagination-info">
        Page {currentPage} of {totalPages}
      </span>
      <button 
        className="pagination-btn"
        onClick={handleNext}
        disabled={currentPage >= totalPages}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

// AI Response Panel Component
export function AIResponsePanel() {
  const { state, dispatch } = useEmail();
  const { aiResponse } = state;

  if (!aiResponse) return null;

  return (
    <div className="ai-response-panel active">
      <div className="ai-response-header">
        <div className="ai-response-icon">⚡</div>
        <span>AI Assistant</span>
        <button 
          className="ai-response-close"
          onClick={() => dispatch({ type: 'SET_AI_RESPONSE', payload: null })}
        >
          <X size={16} />
        </button>
      </div>
      <div 
        className="ai-response-content"
        dangerouslySetInnerHTML={{ __html: aiResponse }}
      />
    </div>
  );
}
