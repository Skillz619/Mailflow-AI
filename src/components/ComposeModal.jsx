import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { generateEmailWithAI, generateSubjectWithAI } from '../utils/aiService';
import { formatDateFull, isValidEmail } from '../utils/helpers';
import { 
  X, Minus, Send, Trash2, Zap, Bold, Italic, Underline, 
  Paperclip, Smile, Loader, Clock, Calendar
} from 'lucide-react';

const AI_SUGGESTIONS = [
  { label: 'Thank You', prompt: 'Write a professional thank you email' },
  { label: 'Follow Up', prompt: 'Write a follow-up email about a job application' },
  { label: 'Meeting Request', prompt: 'Write a meeting request email' },
  { label: 'Introduction', prompt: 'Write a professional introduction email' },
  { label: 'Reminder', prompt: 'Write a polite reminder email' },
];

export default function ComposeModal() {
  const { state, dispatch, showToast } = useEmail();
  const { sendEmail } = useGmailAPI();
  
  const { showComposeModal, replyTo, forwardEmail } = state;
  
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');

  // Initialize form when modal opens
  useEffect(() => {
    if (showComposeModal) {
      if (replyTo) {
        setTo(replyTo.email || '');
        setSubject(replyTo.subject?.startsWith('Re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
        setBody(`\n\n---\nOn ${formatDateFull(replyTo.date)}, ${replyTo.from} wrote:\n${replyTo.snippet}`);
      } else if (forwardEmail) {
        setTo('');
        setSubject(forwardEmail.subject?.startsWith('Fwd:') ? forwardEmail.subject : `Fwd: ${forwardEmail.subject}`);
        setBody(`\n\n---\nForwarded message:\nFrom: ${forwardEmail.from}\nDate: ${formatDateFull(forwardEmail.date)}\nSubject: ${forwardEmail.subject}\n\n${forwardEmail.snippet}`);
      } else {
        setTo('');
        setCc('');
        setSubject('');
        setBody('');
      }
      setAiPrompt('');
      setIsScheduled(false);
      setScheduleDate('');
      setScheduleTime('');
    }
  }, [showComposeModal, replyTo, forwardEmail]);

  const handleClose = () => {
    if (to || subject || body) {
      dispatch({
        type: 'SHOW_CONFIRM_DIALOG',
        payload: {
          title: 'Discard draft?',
          message: 'Your message will be discarded.',
          onConfirm: () => {
            dispatch({ type: 'HIDE_COMPOSE_MODAL' });
          }
        }
      });
    } else {
      dispatch({ type: 'HIDE_COMPOSE_MODAL' });
    }
  };

  const handleMinimize = () => {
    dispatch({ type: 'HIDE_COMPOSE_MODAL' });
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  };

  const handleSend = async () => {
    if (!to.trim()) {
      showToast('Please enter a recipient email', 'error');
      return;
    }
    
    if (!isValidEmail(to.trim())) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    
    if (!subject.trim()) {
      showToast('Please enter a subject', 'error');
      return;
    }
    
    if (!body.trim()) {
      showToast('Please enter a message body', 'error');
      return;
    }

    if (isScheduled) {
      if (!scheduleDate || !scheduleTime) {
        showToast('Please select both date and time for scheduling', 'error');
        return;
      }
      
      const scheduledDateTime = new Date(`${scheduleDate}T${scheduleTime}`);
      const now = new Date();
      
      if (scheduledDateTime <= now) {
        showToast('Scheduled time must be in the future', 'error');
        return;
      }
      
      // Store scheduled email in localStorage (in production, use backend)
      const scheduledEmails = JSON.parse(localStorage.getItem('scheduledEmails') || '[]');
      const newScheduledEmail = {
        id: Date.now().toString(),
        to,
        cc,
        subject,
        body,
        scheduledFor: scheduledDateTime.toISOString(),
        createdAt: new Date().toISOString()
      };
      scheduledEmails.push(newScheduledEmail);
      localStorage.setItem('scheduledEmails', JSON.stringify(scheduledEmails));
      
      const dateStr = scheduledDateTime.toLocaleDateString();
      const timeStr = scheduledDateTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      showToast(`📅 Email scheduled for ${dateStr} at ${timeStr}`, 'success');
      dispatch({ type: 'HIDE_COMPOSE_MODAL' });
      return;
    }

    setIsSending(true);
    const success = await sendEmail(to, cc, subject, body);
    setIsSending(false);

    if (success) {
      dispatch({ type: 'HIDE_COMPOSE_MODAL' });
    }
  };

  const handleGenerateEmail = async (prompt = aiPrompt) => {
    if (!prompt.trim()) {
      showToast('Please describe what you want to write', 'info');
      return;
    }

    setIsGenerating(true);
    
    try {
      const generatedBody = await generateEmailWithAI(prompt);
      setBody(generatedBody);
      
      if (!subject) {
        try {
          const generatedSubject = await generateSubjectWithAI(prompt);
          setSubject(generatedSubject);
        } catch (e) {
          console.log('Could not generate subject:', e);
        }
      }
      
      showToast('Email generated! Review and edit as needed.', 'success');
    } catch (error) {
      console.error('Error generating email:', error);
      showToast(`Failed to generate: ${error.message}`, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSuggestionClick = (prompt) => {
    setAiPrompt(prompt);
    handleGenerateEmail(prompt);
  };

  if (!showComposeModal) return null;

  return (
    <div className="compose-modal-overlay active" onClick={handleOverlayClick}>
      <div className="compose-modal">
        <div className="compose-header">
          <h3>New Message</h3>
          <div className="compose-header-actions">
            <button className="compose-minimize" onClick={handleMinimize} title="Minimize">
              <Minus size={18} />
            </button>
            <button className="compose-close" onClick={handleClose} title="Discard">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="compose-fields">
          <div className="compose-field">
            <label>To</label>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@email.com"
            />
          </div>
          <div className="compose-field">
            <label>Cc</label>
            <input
              type="email"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="cc@email.com"
            />
          </div>
          <div className="compose-field">
            <label>Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject"
            />
          </div>
        </div>

        {/* Schedule Email Section */}
        <div className="schedule-section">
          <div className="schedule-toggle">
            <button 
              className={`schedule-btn ${isScheduled ? 'active' : ''}`}
              onClick={() => setIsScheduled(!isScheduled)}
              title="Schedule Email"
            >
              <Clock size={16} />
              <span>{isScheduled ? 'Cancel Schedule' : 'Schedule Send'}</span>
            </button>
          </div>
          
          {isScheduled && (
            <div className="schedule-inputs">
              <div className="schedule-input-group">
                <Calendar size={16} className="input-icon" />
                <input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                  className="schedule-date-input"
                />
              </div>
              <div className="schedule-input-group">
                <Clock size={16} className="input-icon" />
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="schedule-time-input"
                />
              </div>
            </div>
          )}
        </div>

        <div className="ai-writer-section">
          <div className="ai-writer-header">
            <Zap size={16} />
            <span>AI Writing Assistant</span>
          </div>
          <div className="ai-writer-input">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleGenerateEmail()}
              placeholder="Describe what you want to write (e.g., 'Write a professional follow-up email')"
            />
            <button 
              className={`ai-generate-btn ${isGenerating ? 'loading' : ''}`}
              onClick={() => handleGenerateEmail()}
              disabled={isGenerating}
            >
              {isGenerating ? (
                <>
                  <Loader size={16} className="spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Zap size={16} />
                  Generate
                </>
              )}
            </button>
          </div>
          <div className="ai-suggestions">
            {AI_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.label}
                className="ai-suggestion-btn"
                onClick={() => handleSuggestionClick(suggestion.prompt)}
                disabled={isGenerating}
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        </div>

        <div className="compose-body">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your message here or use AI to generate content..."
          />
        </div>

        <div className="compose-toolbar">
          <div className="compose-toolbar-left">
            <button className="toolbar-btn" title="Bold">
              <Bold size={16} />
            </button>
            <button className="toolbar-btn" title="Italic">
              <Italic size={16} />
            </button>
            <button className="toolbar-btn" title="Underline">
              <Underline size={16} />
            </button>
            <span className="toolbar-divider" />
            <button className="toolbar-btn" title="Attach file">
              <Paperclip size={16} />
            </button>
            <button className="toolbar-btn" title="Insert emoji">
              <Smile size={16} />
            </button>
          </div>
          <div className="compose-toolbar-right">
            <button className="discard-btn" onClick={handleClose}>
              <Trash2 size={16} />
              Discard
            </button>
            <button 
              className={`send-btn ${isSending ? 'loading' : ''}`}
              onClick={handleSend}
              disabled={isSending}
            >
              {isSending ? (
                <>
                  <Loader size={16} className="spin" />
                  {isScheduled ? 'Scheduling...' : 'Sending...'}
                </>
              ) : (
                <>
                  {isScheduled ? <Clock size={16} /> : <Send size={16} />}
                  {isScheduled ? 'Schedule' : 'Send'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
