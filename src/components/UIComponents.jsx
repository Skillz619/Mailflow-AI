import React from 'react';
import { useEmail } from '../context/EmailContext';
import { CONFIG } from '../config';
import { CheckCircle, XCircle, AlertCircle, X, ChevronLeft, ChevronRight, AlertTriangle, Mail, Calendar, RefreshCcw } from 'lucide-react';
import { retrainEmailIntelligence } from '../utils/emailIntelligenceService';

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
  const { emails, sentEmails, draftEmails, spamEmails, trashEmails, allEmails } = state;

  const today = new Date().toDateString();

  // Combine all known email pools (inbox, sent, drafts, spam, trash, all mail)
  // and de-duplicate by ID so global stats match what Gmail shows.
  const pools = [
    ...(emails || []),
    ...(sentEmails || []),
    ...(draftEmails || []),
    ...(spamEmails || []),
    ...(trashEmails || []),
    ...(allEmails || []),
  ];
  const seenIds = new Set();
  const allKnownEmails = pools.filter((e) => {
    if (!e?.id) return false;
    if (seenIds.has(e.id)) return false;
    seenIds.add(e.id);
    return true;
  });

  const stats = {
    urgent: allKnownEmails.filter((e) => e.categories?.includes('urgent')).length,
    unread: allKnownEmails.filter((e) => e.unread).length,
    today: allKnownEmails.filter((e) => new Date(e.date).toDateString() === today).length,
  };

  const handleStatClick = (filter) => {
    dispatch({ type: 'SET_FILTER', payload: filter });
    setTimeout(applyFilter, 0);
  };

  const handleRetrainClick = async (e) => {
    e.stopPropagation();
    
    // Show loading toast
    dispatch({
      type: 'SHOW_TOAST',
      payload: {
        message: 'Requesting AI model retrain...',
        type: 'info',
      },
    });
    
    const ok = await retrainEmailIntelligence('incremental');
    dispatch({
      type: 'SHOW_TOAST',
      payload: {
        message: ok
          ? '✅ AI model retraining started! This may take a few minutes.'
          : '❌ Could not contact email intelligence service. Make sure it\'s running on port 8000.',
        type: ok ? 'success' : 'error',
      },
    });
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
      <button
        className="stat-retrain-btn"
        type="button"
        onClick={handleRetrainClick}
        title="Retrain AI models on latest feedback"
      >
        <RefreshCcw size={16} />
        <span>Retrain AI</span>
      </button>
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
  const { aiResponse, emails, sentEmails, draftEmails, spamEmails, trashEmails, allEmails } = state;

  if (!aiResponse) return null;

  const handleClick = (e) => {
    const link = e.target.closest('.ai-email-link');
    if (!link) return;
    e.preventDefault();

    const emailId = link.getAttribute('data-email-id');
    if (!emailId) return;

    const pools = [
      ...(emails || []),
      ...(sentEmails || []),
      ...(draftEmails || []),
      ...(spamEmails || []),
      ...(trashEmails || []),
      ...(allEmails || []),
    ];
    const email = pools.find((msg) => msg.id === emailId);
    if (!email) return;

    dispatch({ type: 'SHOW_EMAIL_MODAL', payload: email });
  };

  return (
    <div className="ai-response-panel active" onClick={handleClick}>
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
