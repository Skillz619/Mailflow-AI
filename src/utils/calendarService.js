/**
 * Google Calendar API Service
 * Handles calendar event creation and management
 */

import { CONFIG } from '../config';

/**
 * Check if Calendar API is available
 */
export function isCalendarAPIAvailable() {
  return window.gapi?.client?.calendar !== undefined;
}

/**
 * Initialize Calendar API
 */
export async function initCalendarAPI() {
  if (!window.gapi?.client) {
    throw new Error('GAPI client not initialized');
  }
  
  try {
    await window.gapi.client.load('calendar', 'v3');
    return true;
  } catch (error) {
    console.error('Error loading Calendar API:', error);
    return false;
  }
}

/**
 * Create a calendar event
 */
export async function createCalendarEvent(eventData, accessToken) {
  if (!accessToken) {
    throw new Error('Access token required');
  }
  
  // Build start datetime
  const startDateTime = new Date(`${eventData.date}T${eventData.time}`);
  if (isNaN(startDateTime.getTime())) {
    throw new Error('Invalid date or time');
  }
  
  // Build end datetime (add duration)
  const endDateTime = new Date(startDateTime);
  endDateTime.setMinutes(endDateTime.getMinutes() + (eventData.duration || 60));
  
  // Format for Google Calendar API (RFC3339)
  const formatDateTime = (date) => {
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  };
  
  const event = {
    summary: eventData.title || 'Meeting',
    description: eventData.description || '',
    start: {
      dateTime: formatDateTime(startDateTime),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
    },
    end: {
      dateTime: formatDateTime(endDateTime),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
    }
  };
  
  // Add location if provided
  if (eventData.location) {
    event.location = eventData.location;
  }
  
  // Add attendees if provided
  if (eventData.attendees && Array.isArray(eventData.attendees) && eventData.attendees.length > 0) {
    event.attendees = eventData.attendees
      .filter(email => email && email.includes('@'))
      .map(email => ({ email: email.trim() }));
  }
  
  // Add reminders (default: 15 minutes before)
  event.reminders = {
    useDefault: false,
    overrides: [
      { method: 'email', minutes: 24 * 60 }, // 1 day before
      { method: 'popup', minutes: 15 } // 15 minutes before
    ]
  };
  
  try {
    // Try using GAPI client first
    if (window.gapi?.client?.calendar) {
      const response = await window.gapi.client.calendar.events.insert({
        calendarId: 'primary',
        resource: event
      });
      
      return {
        success: true,
        event: response.result,
        id: response.result.id,
        htmlLink: response.result.htmlLink
      };
    }
    
    // Fallback to direct API call
    const response = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(event)
      }
    );
    
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(error.error?.message || `HTTP ${response.status}`);
    }
    
    const result = await response.json();
    
    return {
      success: true,
      event: result,
      id: result.id,
      htmlLink: result.htmlLink
    };
  } catch (error) {
    console.error('Error creating calendar event:', error);
    return {
      success: false,
      error: error.message || 'Failed to create calendar event'
    };
  }
}

/**
 * Check if user has calendar permissions
 */
export async function checkCalendarPermissions(accessToken) {
  try {
    if (window.gapi?.client?.calendar) {
      // Try to list calendars (requires calendar.readonly scope)
      await window.gapi.client.calendar.calendarList.list({
        maxResults: 1
      });
      return true;
    }
    
    // Fallback: try direct API call
    const response = await fetch(
      'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1',
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      }
    );
    
    return response.ok;
  } catch (error) {
    console.error('Error checking calendar permissions:', error);
    return false;
  }
}

/**
 * Format event for display
 */
export function formatEventForDisplay(event) {
  const date = new Date(`${event.date}T${event.time}`);
  const dateStr = date.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
  
  return {
    ...event,
    formattedDate: dateStr,
    formattedTime: timeStr,
    fullDateTime: `${dateStr} at ${timeStr}`
  };
}

/**
 * Validate event data before creating
 */
export function validateEventData(eventData) {
  const errors = [];
  
  if (!eventData.title || eventData.title.trim().length === 0) {
    errors.push('Event title is required');
  }
  
  if (!eventData.date) {
    errors.push('Event date is required');
  } else {
    const date = new Date(`${eventData.date}T${eventData.time || '00:00'}`);
    if (isNaN(date.getTime())) {
      errors.push('Invalid date format');
    }
  }
  
  if (!eventData.time) {
    errors.push('Event time is required');
  } else {
    const timePattern = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timePattern.test(eventData.time)) {
      errors.push('Invalid time format (use HH:MM)');
    }
  }
  
  if (eventData.duration && (typeof eventData.duration !== 'number' || eventData.duration <= 0)) {
    errors.push('Duration must be a positive number (in minutes)');
  }
  
  if (eventData.attendees && Array.isArray(eventData.attendees)) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = eventData.attendees.filter(email => !emailPattern.test(email));
    if (invalidEmails.length > 0) {
      errors.push(`Invalid email addresses: ${invalidEmails.join(', ')}`);
    }
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

