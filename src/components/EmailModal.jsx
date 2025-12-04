import React from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { formatDateFull, getAvatarColor } from '../utils/helpers';
import { X, Reply, Forward, Archive, Trash2 } from 'lucide-react';

export default function EmailModal() {
  const { state, dispatch } = useEmail();
  const { markAsRead, archiveEmail, moveToTrash } = useGmailAPI();
  
  const { showEmailModal, currentEmail, currentFilter } = state;
  
  if (!showEmailModal || !currentEmail) return null;

  const isTrashView = currentFilter === 'trash';

  const handleClose = () => {
    dispatch({ type: 'HIDE_EMAIL_MODAL' });
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  };

  const handleReply = () => {
    handleClose();
    dispatch({ 
      type: 'SHOW_COMPOSE_MODAL', 
      payload: { replyTo: currentEmail } 
    });
  };

  const handleForward = () => {
    handleClose();
    dispatch({ 
      type: 'SHOW_COMPOSE_MODAL', 
      payload: { forwardEmail: currentEmail } 
    });
  };

  const handleArchive = async () => {
    await archiveEmail(currentEmail.id);
    handleClose();
  };

  const handleDelete = () => {
    dispatch({
      type: 'SHOW_CONFIRM_DIALOG',
      payload: {
        title: isTrashView ? 'Permanently Delete?' : 'Move to Trash?',
        message: isTrashView 
          ? 'This email will be permanently deleted. This cannot be undone.'
          : 'This email will be moved to trash.',
        onConfirm: async () => {
          await moveToTrash([currentEmail.id]);
          handleClose();
        }
      }
    });
  };

  // Mark as read when opening
  React.useEffect(() => {
    if (currentEmail?.unread && !isTrashView) {
      markAsRead([currentEmail.id]);
    }
  }, [currentEmail?.id]);

  return (
    <div className="modal-overlay active" onClick={handleOverlayClick}>
      <div className="modal-content">
        <div className="modal-header">
          <div 
            className="modal-avatar"
            style={{ background: getAvatarColor(currentEmail.from) }}
          >
            {currentEmail.from?.charAt(0).toUpperCase() || 'A'}
          </div>
          <div className="modal-header-info">
            <div className="modal-sender">{currentEmail.from}</div>
            <div className="modal-email">{currentEmail.email}</div>
          </div>
          <button className="modal-close" onClick={handleClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-subject">
          <h2>{currentEmail.subject}</h2>
          <div className="modal-meta">
            <span>{formatDateFull(currentEmail.date)}</span>
            <div className="modal-tags">
              {isTrashView && (
                <span className="email-tag trash-tag">TRASH</span>
              )}
              {currentEmail.categories?.map(cat => (
                <span key={cat} className={`email-tag ${cat}`}>{cat}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-body">
          <div 
            className="modal-body-content"
            dangerouslySetInnerHTML={{ 
              __html: currentEmail.body || currentEmail.snippet 
            }}
          />
        </div>

        <div className="modal-actions">
          {!isTrashView && (
            <>
              <button className="modal-action-btn" onClick={handleReply}>
                <Reply size={16} />
                Reply
              </button>
              <button className="modal-action-btn" onClick={handleForward}>
                <Forward size={16} />
                Forward
              </button>
              <button className="modal-action-btn" onClick={handleArchive}>
                <Archive size={16} />
                Archive
              </button>
            </>
          )}
          <button className="modal-action-btn delete" onClick={handleDelete}>
            <Trash2 size={16} />
            {isTrashView ? 'Delete Forever' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
