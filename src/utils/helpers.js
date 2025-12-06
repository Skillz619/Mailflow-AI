import { CONFIG } from '../config';

// Format date for display
export function formatDate(date) {
  const d = new Date(date);
  const now = new Date();
  const diff = now - d;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  
  if (days === 0) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } else if (days === 1) {
    return 'Yesterday';
  } else if (days < 7) {
    return d.toLocaleDateString('en-US', { weekday: 'short' });
  } else {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

export function formatDateFull(date) {
  return new Date(date).toLocaleDateString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

// Get avatar color based on name
export function getAvatarColor(name) {
  const colors = [
    '#6366f1', '#8b5cf6', '#ec4899', '#ef4444',
    '#f59e0b', '#22c55e', '#14b8a6', '#3b82f6',
    '#10b981', '#f97316', '#06b6d4', '#84cc16'
  ];
  let hash = 0;
  const str = name || 'A';
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

// Categorize email based on content
export function categorizeEmail(email) {
  const categories = [];
  const content = `${email.subject || ''} ${email.snippet || ''} ${email.from || ''}`.toLowerCase();
  
  for (const [category, keywords] of Object.entries(CONFIG.CATEGORIES)) {
    if (keywords.some(keyword => content.includes(keyword.toLowerCase()))) {
      categories.push(category);
    }
  }
  
  return categories.length > 0 ? categories.slice(0, 2) : ['updates'];
}

// Parse email headers
export function parseEmailHeaders(headers) {
  const getHeader = (name) => {
    const header = headers?.find(h => h.name.toLowerCase() === name.toLowerCase());
    return header?.value || '';
  };
  
  return {
    from: getHeader('From'),
    to: getHeader('To'),
    subject: getHeader('Subject'),
    date: getHeader('Date')
  };
}

// Extract sender name from email
export function extractSenderName(from) {
  if (!from) return 'Unknown';
  const match = from.match(/^([^<]+)/);
  return match ? match[1].trim().replace(/"/g, '') : from.split('@')[0];
}

// Extract email address
export function extractEmail(from) {
  if (!from) return '';
  const match = from.match(/<([^>]+)>/);
  return match ? match[1] : from;
}

// Check if query is an AI query
export function isAIQuery(query) {
  const q = query.toLowerCase();
  const aiPatterns = [
    'how many', 'summarize', 'summary', 'tell me', 'show me', 
    'find', 'search for', 'where is', 'where are', 'can you',
    'what are', 'what is', 'list', 'get me', 'give me',
    'do i have', 'any emails', 'tasks', 'todo', 'deadline',
    'meeting', 'urgent', 'important'
  ];
  return aiPatterns.some(pattern => q.includes(pattern));
}

// Parse date from query (e.g., "dec 3rd", "december 3", "dec 3", "3rd dec")
function parseDateFromQuery(query) {
  const q = query.toLowerCase();
  
  // Patterns for date matching
  const monthNames = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5,
    jul: 6, july: 6, aug: 7, august: 7, sep: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
  };
  
  // Try to match patterns like "dec 3rd", "december 3", "dec 3", "3rd dec", "3 dec"
  // Pattern 1: "dec 3rd" or "december 3" (month first)
  const pattern1 = q.match(/(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?/i);
  if (pattern1) {
    const monthName = pattern1[1].toLowerCase();
    const day = parseInt(pattern1[2]);
    const month = monthNames[monthName];
    
    if (month !== undefined && day >= 1 && day <= 31) {
      const currentYear = new Date().getFullYear();
      return new Date(currentYear, month, day);
    }
  }
  
  // Pattern 2: "3rd dec" or "3 december" (day first)
  const pattern2 = q.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)/i);
  if (pattern2) {
    const day = parseInt(pattern2[1]);
    const monthName = pattern2[2].toLowerCase();
    const month = monthNames[monthName];
    
    if (month !== undefined && day >= 1 && day <= 31) {
      const currentYear = new Date().getFullYear();
      return new Date(currentYear, month, day);
    }
  }
  
  // Try relative dates like "today", "yesterday"
  if (q.includes('today')) {
    return new Date();
  }
  if (q.includes('yesterday')) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday;
  }
  
  return null;
}

// Filter emails by search query
export function filterEmailsByQuery(emails, query) {
  const q = query.toLowerCase().trim();
  
  // Handle date-based queries FIRST
  const targetDate = parseDateFromQuery(query);
  if (targetDate) {
    const targetDateStr = targetDate.toDateString();
    return emails.filter(e => {
      const emailDate = new Date(e.date);
      return emailDate.toDateString() === targetDateStr;
    });
  }
  
  // Handle priority searches (before any keyword filtering)
  // Check for exact priority matches
  if (q === 'high' || q === 'medium' || q === 'low') {
    return emails.filter(e => e.priority === q);
  }
  
  // Check for "priority" keyword patterns
  if (q.includes('high') && (q.includes('priority') || q === 'high')) {
    return emails.filter(e => e.priority === 'high');
  }
  if (q.includes('medium') && (q.includes('priority') || q === 'medium')) {
    return emails.filter(e => e.priority === 'medium');
  }
  if (q.includes('low') && (q.includes('priority') || q === 'low')) {
    return emails.filter(e => e.priority === 'low');
  }
  
  const allCategories = ['urgent', 'important', 'work', 'personal', 'promotions', 'social', 'updates', 'finance', 'newsletters', 'spam'];
  const mentionedCategory = allCategories.find(cat => q.includes(cat));
  
  const stopWords = ['can', 'you', 'search', 'find', 'where', 'is', 'my', 'the', 'a', 'an', 'for', 'from', 'me', 'email', 'emails', 'mail', 'mails', 'show', 'get', 'exactly', 'are', 'there', 'any', 'all', 'give', 'list', 'summarize', 'summary', 'what', 'how', 'many', 'tell', 'about'];
  const searchKeywords = q
    .split(/\s+/)
    .filter(
      (word) =>
        word.length > 1 &&
        !stopWords.includes(word) &&
        word !== mentionedCategory,
    );
  
  let relevantEmails = [];

  // Start with category filter if a category is mentioned.
  const basePool = mentionedCategory
    ? emails.filter((e) => e.categories?.includes(mentionedCategory))
    : emails;

  if (searchKeywords.length > 0) {
    // For AI queries, use OR logic (any keyword matches) instead of AND (all keywords)
    // This makes search more flexible and returns more relevant results
    // Check if this looks like a natural language query
    const isNaturalLanguage = q.includes(' ') && (
      q.includes('about') || q.includes('from') || q.includes('with') || 
      q.includes('regarding') || q.includes('concerning') || q.includes('related to')
    );
    
    if (isNaturalLanguage) {
      // For natural language queries, use OR logic (any keyword matches)
      relevantEmails = basePool.filter((e) => {
        const body = e.body ? e.body.toLowerCase() : '';
        return searchKeywords.some((term) => {
          return (
            e.subject?.toLowerCase().includes(term) ||
            e.from?.toLowerCase().includes(term) ||
            e.email?.toLowerCase().includes(term) ||
            e.snippet?.toLowerCase().includes(term) ||
            (body && body.includes(term))
          );
        });
      });
    } else {
      // For specific keyword searches, require that ALL keywords match
      // Don't check body if it's not loaded (to avoid triggering fetches)
      relevantEmails = basePool.filter((e) =>
        searchKeywords.every((term) => {
          // Skip body check if body is not loaded (undefined/null) to avoid triggering fetches
          const body = e.body ? e.body.toLowerCase() : '';
          return (
            e.subject?.toLowerCase().includes(term) ||
            e.from?.toLowerCase().includes(term) ||
            e.email?.toLowerCase().includes(term) ||
            e.snippet?.toLowerCase().includes(term) ||
            (body && body.includes(term))
          );
        }),
      );
    }
  } else {
    relevantEmails = basePool;
  }
  
  if (relevantEmails.length === 0) {
    if (q.includes('unread')) {
      relevantEmails = emails.filter(e => e.unread);
    } else if (q.includes('today')) {
      const today = new Date().toDateString();
      relevantEmails = emails.filter(e => new Date(e.date).toDateString() === today);
    } else if (q.includes('starred')) {
      relevantEmails = emails.filter(e => e.starred);
    }
  }
  
  return relevantEmails;
}

// Validate email format
export function isValidEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

// Create raw email message for sending
export function createRawMessage(to, cc, subject, body, from) {
  let email = [
    `To: ${to}`,
    `From: ${from}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    body
  ];
  
  if (cc) {
    email.splice(2, 0, `Cc: ${cc}`);
  }
  
  const rawMessage = btoa(unescape(encodeURIComponent(email.join('\r\n'))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  
  return rawMessage;
}
