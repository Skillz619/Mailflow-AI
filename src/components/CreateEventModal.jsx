import React, { useState, useEffect } from 'react';
import { useEmail } from '../context/EmailContext';
import { useGmailAPI } from '../hooks/useGmailAPI';
import { X, Calendar, Clock, MapPin, Users, FileText } from 'lucide-react';

export default function CreateEventModal({ event, onClose, onSuccess }) {
  const { showToast } = useEmail();
  const { createEvent } = useGmailAPI();
  
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState(60);
  const [location, setLocation] = useState('');
  const [attendees, setAttendees] = useState('');
  const [description, setDescription] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  
  // Initialize form with event data if provided
  useEffect(() => {
    console.log('CreateEventModal: event data received', event);
    if (event) {
      // Fix time format if it's in 12-hour format (e.g., "2:00 PM" -> "14:00")
      let timeValue = event.time || '09:00';
      if (timeValue && (timeValue.includes('AM') || timeValue.includes('PM'))) {
        // Parse 12-hour format to 24-hour format
        const timeMatch = timeValue.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if (timeMatch) {
          let hours = parseInt(timeMatch[1]);
          const minutes = timeMatch[2];
          const period = timeMatch[3].toUpperCase();
          
          if (period === 'PM' && hours !== 12) {
            hours += 12;
          } else if (period === 'AM' && hours === 12) {
            hours = 0;
          }
          
          timeValue = `${String(hours).padStart(2, '0')}:${minutes}`;
          console.log('Converted time from', event.time, 'to', timeValue);
        }
      }
      
      setTitle(event.title || '');
      setDate(event.date || '');
      setTime(timeValue);
      setDuration(event.duration || 60);
      setLocation(event.location || '');
      setAttendees(event.attendees ? event.attendees.join(', ') : '');
      setDescription(event.description || '');
    } else {
      // Set default date to today
      const today = new Date();
      setDate(today.toISOString().split('T')[0]);
      setTime('09:00');
    }
  }, [event]);
  
  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    console.log('CreateEventModal: Form submitted');
    
    if (!title.trim()) {
      showToast('Please enter an event title', 'error');
      return;
    }
    
    if (!date) {
      showToast('Please select a date', 'error');
      return;
    }
    
    if (!time) {
      showToast('Please select a time', 'error');
      return;
    }
    
    setIsCreating(true);
    
    try {
      const eventData = {
        title: title.trim(),
        date: date,
        time: time,
        duration: parseInt(duration) || 60,
        location: location.trim() || undefined,
        attendees: attendees.split(',').map(a => a.trim()).filter(a => a && a.includes('@')),
        description: description.trim() || undefined
      };
      
      console.log('CreateEventModal: Creating event with data', eventData);
      const result = await createEvent(eventData);
      console.log('CreateEventModal: Event creation result', result);
      
      if (result && result.success) {
        if (onSuccess) {
          onSuccess(result.event);
        }
        onClose();
      } else {
        console.error('CreateEventModal: Event creation failed', result);
      }
    } catch (error) {
      console.error('CreateEventModal: Error creating event', error);
      showToast('Failed to create calendar event', 'error');
    } finally {
      setIsCreating(false);
    }
  };
  
  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };
  
  return (
    <div className="modal-overlay active" onClick={handleOverlayClick}>
      <div className="modal-content create-event-modal">
        <div className="modal-header">
          <h2>
            <Calendar size={20} style={{ marginRight: '8px', verticalAlign: 'middle' }} />
            Create Calendar Event
          </h2>
          <button className="modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="create-event-form">
          <div className="form-group">
            <label htmlFor="event-title">
              <FileText size={16} className="input-icon" />
              Event Title *
            </label>
            <input
              id="event-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Meeting with team"
              required
              autoFocus
            />
          </div>
          
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="event-date">
                <Calendar size={16} className="input-icon" />
                Date *
              </label>
              <input
                id="event-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            
            <div className="form-group">
              <label htmlFor="event-time">
                <Clock size={16} className="input-icon" />
                Time *
              </label>
              <input
                id="event-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </div>
            
            <div className="form-group">
              <label htmlFor="event-duration">
                <Clock size={16} className="input-icon" />
                Duration (min)
              </label>
              <input
                id="event-duration"
                type="number"
                value={duration}
                onChange={(e) => setDuration(parseInt(e.target.value) || 60)}
                min="15"
                max="480"
                step="15"
              />
            </div>
          </div>
          
          <div className="form-group">
            <label htmlFor="event-location">
              <MapPin size={16} className="input-icon" />
              Location
            </label>
            <input
              id="event-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Conference Room A or Zoom link"
            />
          </div>
          
          <div className="form-group">
            <label htmlFor="event-attendees">
              <Users size={16} className="input-icon" />
              Attendees (comma-separated emails)
            </label>
            <input
              id="event-attendees"
              type="text"
              value={attendees}
              onChange={(e) => setAttendees(e.target.value)}
              placeholder="john@example.com, jane@example.com"
            />
          </div>
          
          <div className="form-group">
            <label htmlFor="event-description">
              <FileText size={16} className="input-icon" />
              Description
            </label>
            <textarea
              id="event-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Event description or agenda"
              rows="4"
            />
          </div>
          
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isCreating}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isCreating}
            >
              {isCreating ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

