/**
 * Event Detection Utility
 * Detects dates, times, and event information from email content
 */

/**
 * Parse date from text using various formats
 */
export function parseDate(text) {
  if (!text) return null;
  
  const lowerText = text.toLowerCase().trim();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  
  // Relative dates
  if (lowerText.includes('today')) {
    return today;
  }
  if (lowerText.includes('tomorrow')) {
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  }
  if (lowerText.includes('yesterday')) {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday;
  }
  
  // Day of week (next Monday, this Friday, etc.)
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let i = 0; i < dayNames.length; i++) {
    const dayName = dayNames[i];
    if (lowerText.includes(dayName)) {
      const dayIndex = i;
      const currentDay = now.getDay();
      let daysUntil = dayIndex - currentDay;
      
      if (lowerText.includes('next')) {
        daysUntil += 7;
      } else if (daysUntil <= 0) {
        daysUntil += 7; // Next occurrence
      }
      
      const targetDate = new Date(today);
      targetDate.setDate(targetDate.getDate() + daysUntil);
      return targetDate;
    }
  }
  
  // Month day patterns: "January 15", "Jan 15", "15th January", "15 Jan"
  const monthNames = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5,
    jul: 6, july: 6, aug: 7, august: 7, sep: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
  };
  
  // Pattern 1: "January 15" or "Jan 15"
  const pattern1 = text.match(/(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?/i);
  if (pattern1) {
    const monthName = pattern1[1].toLowerCase();
    const day = parseInt(pattern1[2]);
    const month = monthNames[monthName];
    
    if (month !== undefined && day >= 1 && day <= 31) {
      const year = now.getFullYear();
      const date = new Date(year, month, day);
      // If date is in the past, assume next year
      if (date < today) {
        date.setFullYear(year + 1);
      }
      return date;
    }
  }
  
  // Pattern 2: "15th January" or "15 January"
  const pattern2 = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)/i);
  if (pattern2) {
    const day = parseInt(pattern2[1]);
    const monthName = pattern2[2].toLowerCase();
    const month = monthNames[monthName];
    
    if (month !== undefined && day >= 1 && day <= 31) {
      const year = now.getFullYear();
      const date = new Date(year, month, day);
      if (date < today) {
        date.setFullYear(year + 1);
      }
      return date;
    }
  }
  
  // Pattern 3: MM/DD or DD/MM format
  const pattern3 = text.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (pattern3) {
    let month, day, year;
    // Try MM/DD first (US format)
    month = parseInt(pattern3[1]) - 1;
    day = parseInt(pattern3[2]);
    year = pattern3[3] ? parseInt(pattern3[3]) : now.getFullYear();
    
    if (year < 100) {
      year += 2000;
    }
    
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const date = new Date(year, month, day);
      if (date >= today) {
        return date;
      }
    }
    
    // Try DD/MM (European format)
    day = parseInt(pattern3[1]);
    month = parseInt(pattern3[2]) - 1;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const date = new Date(year, month, day);
      if (date >= today) {
        return date;
      }
    }
  }
  
  // ISO format: YYYY-MM-DD
  const isoPattern = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoPattern) {
    const year = parseInt(isoPattern[1]);
    const month = parseInt(isoPattern[2]) - 1;
    const day = parseInt(isoPattern[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return new Date(year, month, day);
    }
  }
  
  return null;
}

/**
 * Parse time from text
 */
export function parseTime(text) {
  if (!text) return null;
  
  const lowerText = text.toLowerCase().trim();
  
  // IMPORTANT: Check 12-hour format FIRST to avoid matching "2:00" before "2:00 PM"
  // 12-hour format: "3:30 PM", "3:30pm", "3 PM", "2:00 PM"
  const time12Pattern = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (time12Pattern) {
    let hours = parseInt(time12Pattern[1]);
    const minutes = time12Pattern[2] ? parseInt(time12Pattern[2]) : 0;
    const period = time12Pattern[3].toLowerCase();
    
    if (hours >= 1 && hours <= 12 && minutes >= 0 && minutes <= 59) {
      if (period === 'pm' && hours !== 12) {
        hours += 12;
      } else if (period === 'am' && hours === 12) {
        hours = 0;
      }
      return { hours, minutes };
    }
  }
  
  // 24-hour format: "15:30", "15:30:00" (only if no AM/PM found)
  const time24Pattern = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (time24Pattern) {
    const hours = parseInt(time24Pattern[1]);
    const minutes = parseInt(time24Pattern[2]);
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return { hours, minutes };
    }
  }
  
  // Time words: "noon", "midnight", "morning", "afternoon", "evening"
  if (lowerText.includes('noon') || lowerText.includes('12:00 pm') || lowerText.includes('12 pm')) {
    return { hours: 12, minutes: 0 };
  }
  if (lowerText.includes('midnight') || lowerText.includes('12:00 am') || lowerText.includes('12 am')) {
    return { hours: 0, minutes: 0 };
  }
  if (lowerText.includes('morning')) {
    return { hours: 9, minutes: 0 }; // Default morning time
  }
  if (lowerText.includes('afternoon')) {
    return { hours: 14, minutes: 0 }; // Default afternoon time
  }
  if (lowerText.includes('evening')) {
    return { hours: 18, minutes: 0 }; // Default evening time
  }
  
  return null;
}

/**
 * Parse duration from text (e.g., "1 hour", "30 minutes", "2 hours")
 */
export function parseDuration(text) {
  if (!text) return 60; // Default 1 hour
  
  const lowerText = text.toLowerCase();
  
  // Hours
  const hourPattern = lowerText.match(/(\d+)\s*(?:hour|hr|h)(?:s)?/);
  if (hourPattern) {
    return parseInt(hourPattern[1]) * 60;
  }
  
  // Minutes
  const minutePattern = lowerText.match(/(\d+)\s*(?:minute|min|m)(?:s)?/);
  if (minutePattern) {
    return parseInt(minutePattern[1]);
  }
  
  return 60; // Default 1 hour
}

/**
 * Extract location from text
 */
export function extractLocation(text) {
  if (!text) return null;
  
  // Common location patterns
  const locationPatterns = [
    /(?:at|in|location|venue|place|address|room|office|conference room|meeting room|hall|auditorium)[:\s]+([A-Z][^.!?\n]{5,50})/i,
    /([A-Z][a-z]+\s+(?:Room|Hall|Building|Office|Center|Theater|Auditorium)[\s\w]*)/,
    /(?:zoom|teams|meet|google meet|webex|skype)[\s\w:]*/i,
  ];
  
  for (const pattern of locationPatterns) {
    const match = text.match(pattern);
    if (match) {
      let location = match[1] || match[0];
      location = location.trim();
      // Clean up common prefixes
      location = location.replace(/^(at|in|location|venue|place|address|room|office)[:\s]+/i, '');
      if (location.length > 5 && location.length < 100) {
        return location.trim();
      }
    }
  }
  
  return null;
}

/**
 * Extract attendees from email
 */
export function extractAttendees(email) {
  const attendees = [];
  
  // From email headers
  if (email.email) {
    attendees.push(email.email);
  }
  
  // From email body (look for email addresses)
  if (email.body) {
    const emailPattern = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
    const matches = email.body.match(emailPattern);
    if (matches) {
      matches.forEach(match => {
        if (!attendees.includes(match)) {
          attendees.push(match);
        }
      });
    }
  }
  
  // From To/Cc headers if available
  if (email.labels) {
    // This would need to be extracted from email headers
    // For now, we'll rely on body parsing
  }
  
  return attendees;
}

/**
 * Detect events from email using AI (Gemini API)
 */
export async function detectEventsWithAI(email, geminiApiKey) {
  if (!geminiApiKey) return [];
  
  try {
    const emailText = `${email.subject}\n\n${email.body || email.snippet}`;
    
    const prompt = `Analyze this email and extract any calendar events or meetings mentioned. Return a JSON array of events with this structure:
[
  {
    "title": "Event title",
    "date": "YYYY-MM-DD",
    "time": "HH:MM in 24-hour format",
    "duration": 60 (minutes),
    "location": "Location if mentioned",
    "attendees": ["email1@example.com", "email2@example.com"],
    "description": "Event description"
  }
]

If no events are found, return an empty array [].

Email content:
${emailText.substring(0, 2000)}

Return ONLY valid JSON, no markdown, no code blocks.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${geminiApiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: prompt
            }]
          }]
        })
      }
    );
    
    if (!response.ok) {
      console.error('Gemini API error:', response.status);
      return [];
    }
    
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!text) return [];
    
    // Extract JSON from response (remove markdown if present)
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];
    
    try {
      const events = JSON.parse(jsonMatch[0]);
      return Array.isArray(events) ? events : [];
    } catch (e) {
      console.error('Error parsing AI response:', e);
      return [];
    }
  } catch (error) {
    console.error('Error detecting events with AI:', error);
    return [];
  }
}

/**
 * Detect events from email using rule-based parsing
 */
export function detectEventsFromEmail(email) {
  const events = [];
  const text = `${email.subject} ${email.body || email.snippet}`;
  
  // Find date mentions
  const date = parseDate(text);
  if (!date) return events;
  
  // Find time mentions
  const time = parseTime(text);
  
  // Extract location
  const location = extractLocation(text);
  
  // Extract attendees
  const attendees = extractAttendees(email);
  
  // Generate event title from subject or first sentence
  let title = email.subject || 'Meeting';
  if (title.length > 50) {
    title = title.substring(0, 50) + '...';
  }
  
  // Default time if not found
  const eventTime = time || { hours: 9, minutes: 0 };
  
  // Parse duration
  const duration = parseDuration(text);
  
  // Create event object
  const event = {
    title: title,
    date: date.toISOString().split('T')[0], // YYYY-MM-DD
    time: `${String(eventTime.hours).padStart(2, '0')}:${String(eventTime.minutes).padStart(2, '0')}`,
    duration: duration,
    location: location,
    attendees: attendees,
    description: email.snippet || email.subject,
    source: 'email',
    emailId: email.id
  };
  
  events.push(event);
  
  return events;
}

/**
 * Combine AI and rule-based detection
 */
export async function detectAllEvents(email, geminiApiKey) {
  // Try AI detection first (more accurate)
  const aiEvents = await detectEventsWithAI(email, geminiApiKey);
  
  if (aiEvents.length > 0) {
    // Enhance AI events with additional data
    return aiEvents.map(event => {
      // Normalize time format - convert 12-hour to 24-hour if needed
      let normalizedTime = event.time || '09:00';
      if (normalizedTime && (normalizedTime.includes('AM') || normalizedTime.includes('PM'))) {
        // Parse 12-hour format to 24-hour format
        const timeMatch = normalizedTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if (timeMatch) {
          let hours = parseInt(timeMatch[1]);
          const minutes = timeMatch[2];
          const period = timeMatch[3].toUpperCase();
          
          if (period === 'PM' && hours !== 12) {
            hours += 12;
          } else if (period === 'AM' && hours === 12) {
            hours = 0;
          }
          
          normalizedTime = `${String(hours).padStart(2, '0')}:${minutes}`;
        }
      }
      
      return {
        ...event,
        source: 'ai',
        emailId: email.id,
        // Ensure date is in correct format
        date: event.date || new Date().toISOString().split('T')[0],
        // Ensure time is in correct format (24-hour)
        time: normalizedTime,
        // Ensure duration is a number
        duration: typeof event.duration === 'number' ? event.duration : 60
      };
    });
  }
  
  // Fallback to rule-based detection
  return detectEventsFromEmail(email);
}

