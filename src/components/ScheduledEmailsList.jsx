import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { Clock, Trash2, Send } from 'lucide-react';
import { useGmailAPI } from '../hooks/useGmailAPI';

export default function ScheduledEmailsList() {
  const [scheduledEmails, setScheduledEmails] = useState([]);
  const { showToast, dispatch } = useEmail();
  const { sendEmail } = useGmailAPI();

  const loadScheduledEmails = () => {
    try {
      const emails = JSON.parse(localStorage.getItem('scheduledEmails') || '[]');
      setScheduledEmails(emails);
    } catch (e) {
      console.error('Error loading scheduled emails:', e);
      setScheduledEmails([]);
    }
  };

  useEffect(() => {
    loadScheduledEmails();
    // Refresh every 30 seconds
    const interval = setInterval(loadScheduledEmails, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleDelete = (emailId) => {
    dispatch({
      type: 'SHOW_CONFIRM_DIALOG',
      payload: {
        title: 'Cancel Scheduled Email?',
        message: 'This scheduled email will be cancelled and removed.',
        onConfirm: () => {
          const updated = scheduledEmails.filter(e => e.id !== emailId);
          localStorage.setItem('scheduledEmails', JSON.stringify(updated));
          setScheduledEmails(updated);
          showToast('Scheduled email cancelled', 'success');
        }
      }
    });
  };

  const handleSendNow = async (email) => {
    try {
      const success = await sendEmail(email.to, email.cc, email.subject, email.body);
      if (success) {
        const updated = scheduledEmails.filter(e => e.id !== email.id);
        localStorage.setItem('scheduledEmails', JSON.stringify(updated));
        setScheduledEmails(updated);
      }
    } catch (error) {
      console.error('Error sending email:', error);
    }
  };

  const getAvatarColor = (email) => {
    const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
    const index = email.charCodeAt(0) % colors.length;
    return colors[index];
  };

  if (scheduledEmails.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📅</div>
        <h3>No scheduled emails</h3>
        <p>Schedule emails to send them later</p>
      </div>
    );
  }

  return (
    <div className="email-list">
      {scheduledEmails.map((email) => {
        const scheduledTime = new Date(email.scheduledFor);
        const now = new Date();
        const isPending = scheduledTime > now;
        
        return (
          <div
            key={email.id}
            className="email-item scheduled-item"
          >
            <div 
              className="email-avatar"
              style={{ background: getAvatarColor(email.to) }}
            >
              {email.to.charAt(0).toUpperCase()}
            </div>
            
            <div className="email-body">
              <div className="email-header">
                <span className="email-sender">To: {email.to}</span>
                <span className="email-time">
                  <Clock size={14} style={{ marginRight: 4 }} />
                  {scheduledTime.toLocaleDateString()} {scheduledTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div className="email-subject">{email.subject}</div>
              <div className="email-preview">{email.body.substring(0, 100)}...</div>
              <div className="email-tags">
                <span className={`email-tag ${isPending ? 'scheduled-tag' : 'ready-tag'}`}>
                  {isPending ? 'SCHEDULED' : 'READY TO SEND'}
                </span>
              </div>
            </div>

            <div className="trash-actions">
              <button
                className="trash-action-btn send-now-btn"
                onClick={() => handleSendNow(email)}
                title="Send Now"
              >
                <Send size={16} />
              </button>
              <button
                className="trash-action-btn delete-permanent-btn"
                onClick={() => handleDelete(email.id)}
                title="Cancel Schedule"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

