import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { formatDateFull, getAvatarColor, extractEmail } from '../utils/helpers';
import { summarizeEmail } from '../utils/aiService';
import { sendEmailFeedback } from '../utils/emailIntelligenceService';
import { formatEventForDisplay } from '../utils/calendarService';
import CreateEventModal from './CreateEventModal';
import { X, Reply, Forward, Archive, Trash2, Loader, ThumbsUp, ThumbsDown, Calendar, MapPin, Clock, Users } from 'lucide-react';

export default function EmailModal() {
  const { state, dispatch, showToast } = useEmail();
  const { markAsRead, archiveEmail, moveToTrash, permanentlyDelete, fetchEmailBody, detectEvents, createEvent, sendEmail } = useGmailAPI();
  const [emailBody, setEmailBody] = useState('');
  const [isLoadingBody, setIsLoadingBody] = useState(false);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  const [detectedEvents, setDetectedEvents] = useState([]);
  const [isDetectingEvents, setIsDetectingEvents] = useState(false);
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  
  const { showEmailModal, currentEmail, currentFilter, emailsWithScheduledMeetings } = state;
  const hasScheduledMeeting = currentEmail?.id && emailsWithScheduledMeetings?.has(currentEmail.id);
  
  // Load email body when modal opens
  useEffect(() => {
    if (showEmailModal && currentEmail) {
      if (currentEmail.body) {
        setEmailBody(currentEmail.body);
      } else {
        setIsLoadingBody(true);
        fetchEmailBody(currentEmail.id).then(body => {
          setEmailBody(body || currentEmail.snippet || '');
          setIsLoadingBody(false);
        });
      }
      
      // Mark as read
      if (currentEmail.unread && currentFilter !== 'trash') {
        markAsRead([currentEmail.id]);
      }
    }
  }, [showEmailModal, currentEmail?.id]);

  // Generate a one-line AI summary for this email when opened (once).
  useEffect(() => {
    let cancelled = false;
    const maybeSummarize = async () => {
      if (!showEmailModal || !currentEmail) return;
      if (currentEmail.summary) return;
      const bodyForSummary = currentEmail.body || emailBody || currentEmail.snippet;
      if (!bodyForSummary) return;

      setIsGeneratingSummary(true);
      try {
        const html = await summarizeEmail({
          ...currentEmail,
          body: bodyForSummary,
        });
        if (!cancelled && html) {
          dispatch({
            type: 'SET_EMAIL_SUMMARY',
            payload: { id: currentEmail.id, summary: html },
          });
        }
      } catch (e) {
        console.error('Error generating email summary:', e);
      } finally {
        if (!cancelled) {
          setIsGeneratingSummary(false);
        }
      }
    };

    maybeSummarize();

    return () => {
      cancelled = true;
    };
    // We intentionally depend on the ID and body snippet, not the whole object,
    // to avoid re-running unnecessarily.
  }, [showEmailModal, currentEmail?.id, emailBody]);

  // Detect events from email when modal opens
  useEffect(() => {
    let cancelled = false;
    const detectEventsFromEmail = async () => {
      if (!showEmailModal || !currentEmail) return;
      if (detectedEvents.length > 0) return; // Already detected
      
      const bodyForDetection = currentEmail.body || emailBody || currentEmail.snippet;
      if (!bodyForDetection || bodyForDetection.length < 20) return; // Too short
      
      setIsDetectingEvents(true);
      try {
        const events = await detectEvents({
          ...currentEmail,
          body: bodyForDetection,
        });
        
        if (!cancelled && events && events.length > 0) {
          setDetectedEvents(events);
        }
      } catch (e) {
        console.error('Error detecting events:', e);
      } finally {
        if (!cancelled) {
          setIsDetectingEvents(false);
        }
      }
    };

    // Small delay to let email body load first
    const timeoutId = setTimeout(() => {
      detectEventsFromEmail();
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [showEmailModal, currentEmail?.id, emailBody, detectEvents]);

  if (!showEmailModal || !currentEmail) return null;

  const isTrashView = currentFilter === 'trash';

  const handleClose = () => {
    dispatch({ type: 'HIDE_EMAIL_MODAL' });
    setEmailBody('');
    setDetectedEvents([]);
    setSelectedEvent(null);
  };
  
  const handleCreateEvent = (event = null) => {
    console.log('Create Event clicked', event);
    setSelectedEvent(event);
    setShowCreateEventModal(true);
  };
  
  const handleEventCreated = async (createdEvent) => {
    showToast('Calendar event created successfully!', 'success');
    setShowCreateEventModal(false);
    
    // Mark email as having a scheduled meeting
    if (currentEmail?.id) {
      dispatch({ type: 'MARK_EMAIL_MEETING_SCHEDULED', payload: currentEmail.id });
    }
    
    // Remove event from detected events list
    if (selectedEvent) {
      setDetectedEvents(prev => prev.filter(e => e !== selectedEvent));
    }
    
    // Send confirmation email to sender
    if (currentEmail && (createdEvent || selectedEvent)) {
      try {
        const senderEmail = extractEmail(currentEmail.from);
        const eventData = createdEvent || selectedEvent;
        
        // Parse date and time from event
        let eventDate;
        if (createdEvent?.start?.dateTime) {
          eventDate = new Date(createdEvent.start.dateTime);
        } else if (eventData?.date && eventData?.time) {
          eventDate = new Date(`${eventData.date}T${eventData.time}`);
        } else {
          eventDate = new Date(); // Fallback
        }
        
        const formattedDate = eventDate.toLocaleDateString('en-US', { 
          weekday: 'long', 
          year: 'numeric', 
          month: 'long', 
          day: 'numeric' 
        });
        const formattedTime = eventDate.toLocaleTimeString('en-US', { 
          hour: 'numeric', 
          minute: '2-digit',
          hour12: true 
        });
        
        const location = createdEvent?.location || eventData?.location || 'TBD';
        const eventTitle = createdEvent?.summary || eventData?.title || currentEmail.subject;
        const subject = `Re: ${currentEmail.subject}`;
        const body = `Hi,

Thank you for the meeting invitation. I've scheduled the meeting in my calendar:

Meeting: ${eventTitle}
Date: ${formattedDate}
Time: ${formattedTime}
Location: ${location}

Looking forward to it!

Best regards`;

        await sendEmail(senderEmail, '', subject, body);
        showToast('Confirmation email sent to sender', 'success');
      } catch (error) {
        console.error('Error sending confirmation email:', error);
        // Don't show error toast - event was created successfully, email is optional
      }
    }
    
    setSelectedEvent(null);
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
          if (isTrashView) {
            await permanentlyDelete([currentEmail.id]);
          } else {
            await moveToTrash([currentEmail.id]);
          }
          handleClose();
        }
      }
    });
  };
 
  const handleThumbFeedback = async (isPositive) => {
    if (isSendingFeedback) return;
    if (!currentEmail) return;
    setIsSendingFeedback(true);
    try {
      const ok = await sendEmailFeedback(
        currentEmail,
        currentEmail.priority || null,
        isPositive,
        currentEmail.categories || [],
      );
      if (ok) {
        dispatch({
          type: 'SHOW_TOAST',
          payload: {
            message: 'Thanks for the feedback! The AI will learn from this.',
            type: 'success',
          },
        });
      } else {
        dispatch({
          type: 'SHOW_TOAST',
          payload: {
            message: 'Could not send AI feedback right now.',
            type: 'error',
          },
        });
      }
    } finally {
      setIsSendingFeedback(false);
    }
  };

  return (
    <div className="modal-overlay active" onClick={handleOverlayClick}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div 
            className="modal-avatar"
            style={{ background: getAvatarColor(currentEmail.from) }}
          >
            {currentEmail.from?.charAt(0)?.toUpperCase() || 'A'}
          </div>
          <div className="modal-header-info">
            <div className="modal-sender">{currentEmail.from || 'Unknown'}</div>
            <div className="modal-email">{currentEmail.email || ''}</div>
          </div>
          <button className="modal-close" onClick={handleClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-subject">
          <h2>{currentEmail.subject || '(No Subject)'}</h2>
          <div className="modal-meta">
            <span>{formatDateFull(currentEmail.date)}</span>
            <div className="modal-tags">
              {currentEmail.priority && (
                <span className={`email-tag priority-${currentEmail.priority}`}>
                  PRIORITY: {currentEmail.priority.toUpperCase()}
                </span>
              )}
              {isTrashView && (
                <span className="email-tag trash-tag">TRASH</span>
              )}
              {hasScheduledMeeting && (
                <span className="email-tag meeting-scheduled">MEETING SCHEDULED</span>
              )}
              {currentEmail.categories?.map(cat => (
                <span key={cat} className={`email-tag ${cat}`}>{cat}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-body">
          {isLoadingBody ? (
            <div className="loading-state">
              <Loader className="spin" size={24} />
              <p>Loading email...</p>
            </div>
          ) : (
            <>
              {currentEmail.summary && (
                <div className="modal-ai-summary">
                  <div className="modal-ai-summary-header">
                    <span className="modal-ai-label">AI summary</span>
                    {isGeneratingSummary && (
                      <Loader className="spin small" size={16} />
                    )}
                  </div>
                  <div
                    className="modal-ai-summary-body"
                    dangerouslySetInnerHTML={{ __html: currentEmail.summary }}
                  />
                </div>
              )}
              {!currentEmail.summary && isGeneratingSummary && (
                <div className="modal-ai-summary loading-state">
                  <Loader className="spin small" size={16} />
                  <p>Letting AI read this email…</p>
                </div>
              )}
              
              {/* Detected Events Section */}
              {!hasScheduledMeeting && (detectedEvents.length > 0 || isDetectingEvents) && (
                <div className="modal-detected-events">
                  <div className="modal-detected-events-header">
                    <Calendar size={16} />
                    <span className="modal-ai-label">
                      {isDetectingEvents ? 'Detecting events...' : `Detected ${detectedEvents.length} event${detectedEvents.length === 1 ? '' : 's'}`}
                    </span>
                    {isDetectingEvents && (
                      <Loader className="spin small" size={16} style={{ marginLeft: '8px' }} />
                    )}
                  </div>
                  
                  {detectedEvents.length > 0 && (
                    <div className="detected-events-list">
                      {detectedEvents.map((event, index) => {
                        const formatted = formatEventForDisplay(event);
                        return (
                          <div key={index} className="detected-event-card">
                            <div className="detected-event-header">
                              <h4>{event.title}</h4>
                              {!hasScheduledMeeting && (
                                <button
                                  className="btn-create-event"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleCreateEvent(event);
                                  }}
                                  title="Create calendar event"
                                >
                                  <Calendar size={14} />
                                  Create Event
                                </button>
                              )}
                            </div>
                            <div className="detected-event-details">
                              <div className="detected-event-detail">
                                <Clock size={14} />
                                <span>{formatted.fullDateTime}</span>
                              </div>
                              {event.location && (
                                <div className="detected-event-detail">
                                  <MapPin size={14} />
                                  <span>{event.location}</span>
                                </div>
                              )}
                              {event.attendees && event.attendees.length > 0 && (
                                <div className="detected-event-detail">
                                  <Users size={14} />
                                  <span>{event.attendees.length} attendee{event.attendees.length === 1 ? '' : 's'}</span>
                                </div>
                              )}
                              {event.duration && (
                                <div className="detected-event-detail">
                                  <Clock size={14} />
                                  <span>{event.duration} minutes</span>
                                </div>
                              )}
                            </div>
                            {event.description && (
                              <div className="detected-event-description">
                                {event.description}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  
                  {detectedEvents.length === 0 && !isDetectingEvents && !hasScheduledMeeting && (
                    <button
                      className="btn-create-event-manual"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleCreateEvent();
                      }}
                      title="Create calendar event manually"
                    >
                      <Calendar size={16} />
                      Create Event from Email
                    </button>
                  )}
                </div>
              )}
              
              <div
                className="modal-body-content"
                dangerouslySetInnerHTML={{
                  __html: emailBody || currentEmail.snippet || 'No content',
                }}
              />
            </>
          )}
        </div>

        <div className="modal-ai-feedback">
          <span className="modal-ai-label">
            Is this AI classification/summary helpful?
          </span>
          <div className="modal-ai-buttons">
            <button
              className="ai-thumb-btn ai-thumb-up"
              onClick={() => handleThumbFeedback(true)}
              disabled={isSendingFeedback}
              title="This looks good"
            >
              <ThumbsUp size={16} />
            </button>
            <button
              className="ai-thumb-btn ai-thumb-down"
              onClick={() => handleThumbFeedback(false)}
              disabled={isSendingFeedback}
              title="This is not accurate"
            >
              <ThumbsDown size={16} />
            </button>
          </div>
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
              {!hasScheduledMeeting && (
                <button 
                  className="modal-action-btn" 
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCreateEvent();
                  }}
                  title="Create calendar event"
                >
                  <Calendar size={16} />
                  Create Event
                </button>
              )}
            </>
          )}
          <button className="modal-action-btn delete" onClick={handleDelete}>
            <Trash2 size={16} />
            {isTrashView ? 'Delete Forever' : 'Delete'}
          </button>
        </div>
      </div>
      
      {/* Create Event Modal */}
      {showCreateEventModal && (
        <CreateEventModal
          event={selectedEvent}
          onClose={() => {
            setShowCreateEventModal(false);
            setSelectedEvent(null);
          }}
          onSuccess={handleEventCreated}
        />
      )}
    </div>
  );
}
