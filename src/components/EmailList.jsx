import React, { useEffect, useRef } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { CONFIG } from '../config';
import { formatDate, getAvatarColor } from '../utils/helpers';
import { Star, RotateCcw, Trash2, Loader } from 'lucide-react';

export default function EmailList() {
  const { state, dispatch } = useEmail();
  const { toggleStar, restoreFromTrash, permanentlyDelete } = useGmailAPI();
  
  const { 
    filteredEmails, 
    selectedEmails, 
    currentPage, 
    currentFilter,
    isLoading,
    totalPages,
    emailsWithScheduledMeetings,
  } = state;

  const isTrashView = currentFilter === 'trash';
  const listRef = useRef(null);
  
  const start = (currentPage - 1) * CONFIG.EMAILS_PER_PAGE;
  const end = start + CONFIG.EMAILS_PER_PAGE;
  const emailsToShow = filteredEmails.slice(0, end);

  const getSummaryPreview = (email) => {
    if (!email.summary) return email.snippet;
    const text = email.summary.replace(/<[^>]+>/g, ' ');
    return text.replace(/\s+/g, ' ').trim();
  };

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;

    const handleScroll = () => {
      const { scrollTop, clientHeight, scrollHeight } = el;
      if (scrollTop + clientHeight >= scrollHeight - 80) {
        if (currentPage < totalPages) {
          dispatch({ type: 'SET_PAGE', payload: currentPage + 1 });
        }
      }
    };

    el.addEventListener('scroll', handleScroll);
    return () => el.removeEventListener('scroll', handleScroll);
  }, [currentPage, totalPages, dispatch]);

  const handleEmailClick = (email) => {
    dispatch({ type: 'SHOW_EMAIL_MODAL', payload: email });
  };

  const handleCheckboxClick = (e, emailId) => {
    e.stopPropagation();
    dispatch({ type: 'TOGGLE_EMAIL_SELECTION', payload: emailId });
  };

  const handleStarClick = (e, emailId) => {
    e.stopPropagation();
    toggleStar(emailId);
  };

  const handleRestore = (e, emailId) => {
    e.stopPropagation();
    restoreFromTrash(emailId);
  };

  const handlePermanentDelete = (e, emailId) => {
    e.stopPropagation();
    dispatch({
      type: 'SHOW_CONFIRM_DIALOG',
      payload: {
        title: 'Permanently Delete?',
        message: 'This email will be permanently deleted. This cannot be undone.',
        onConfirm: () => permanentlyDelete([emailId])
      }
    });
  };

  if (isLoading) {
    return (
      <div className="loading-state">
        <div className="loading-spinner">
          <Loader className="spin" size={48} />
        </div>
        <p>Loading your emails...</p>
        <span className="loading-subtext">Categorizing with AI...</span>
      </div>
    );
  }

  if (emailsToShow.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📭</div>
        <h3>No emails found</h3>
        <p>Try adjusting your filters or search query</p>
      </div>
    );
  }

  return (
    <div className="email-list" ref={listRef}>
      {emailsToShow.map((email, index) => (
        <div
          key={email.id}
          className={`email-item ${email.unread ? 'unread' : ''} ${selectedEmails.has(email.id) ? 'selected' : ''} ${isTrashView ? 'trash-item' : ''}`}
          onClick={() => handleEmailClick(email)}
          style={{ animationDelay: `${index * 0.03}s` }}
        >
          <div
            className={`email-checkbox ${selectedEmails.has(email.id) ? 'checked' : ''}`}
            onClick={(e) => handleCheckboxClick(e, email.id)}
          />
          
          <div
            className={`email-star ${email.starred ? 'starred' : ''}`}
            onClick={(e) => handleStarClick(e, email.id)}
          >
            <Star 
              size={16} 
              fill={email.starred ? 'currentColor' : 'none'} 
            />
          </div>
          
          <div 
            className="email-avatar"
            style={{ background: getAvatarColor(email.from) }}
          >
            {email.from?.charAt(0).toUpperCase() || 'A'}
          </div>
          
          <div className="email-body">
            <div className="email-header">
              <div className="email-header-left">
                {email.unread && <span className="unread-dot" />}
                <span className="email-sender">{email.from}</span>
              </div>
              <span className="email-time">{formatDate(email.date)}</span>
            </div>
            <div className="email-subject">
              {email.subject}
              {email.priority && (
                <span className={`priority-chip priority-${email.priority}`}>
                  {email.priority.toUpperCase()}
                </span>
              )}
            </div>
            <div className="email-preview">
              {getSummaryPreview(email) || email.snippet}
            </div>
            <div className="email-tags">
              {isTrashView && (
                <span className="email-tag trash-tag">TRASH</span>
              )}
              {emailsWithScheduledMeetings?.has(email.id) && (
                <span className="email-tag meeting-scheduled">MEETING SCHEDULED</span>
              )}
              {email.categories?.map(cat => (
                <span key={cat} className={`email-tag ${cat}`}>{cat}</span>
              ))}
            </div>
          </div>

          {isTrashView && (
            <div className="trash-actions">
              <button
                className="trash-action-btn restore-btn"
                onClick={(e) => handleRestore(e, email.id)}
                title="Restore to Inbox"
              >
                <RotateCcw size={16} />
              </button>
              <button
                className="trash-action-btn delete-permanent-btn"
                onClick={(e) => handlePermanentDelete(e, email.id)}
                title="Delete Permanently"
              >
                <Trash2 size={16} />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
