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

// Filter emails by search query
export function filterEmailsByQuery(emails, query) {
  const q = query.toLowerCase();
  
  const allCategories = ['urgent', 'important', 'work', 'personal', 'promotions', 'social', 'updates', 'finance', 'newsletters', 'spam'];
  const mentionedCategory = allCategories.find(cat => q.includes(cat));
  
  const stopWords = ['can', 'you', 'search', 'find', 'where', 'is', 'my', 'the', 'a', 'an', 'for', 'from', 'me', 'email', 'emails', 'mail', 'mails', 'show', 'get', 'exactly', 'are', 'there', 'any', 'all', 'give', 'list', 'summarize', 'summary', 'what', 'how', 'many', 'tell', 'about'];
  const searchKeywords = q.split(/\s+/).filter(word => word.length > 1 && !stopWords.includes(word));
  
  let relevantEmails = [];
  
  if (searchKeywords.length > 0) {
    relevantEmails = emails.filter(e => 
      searchKeywords.some(term =>
        e.subject?.toLowerCase().includes(term) ||
        e.from?.toLowerCase().includes(term) ||
        e.email?.toLowerCase().includes(term) ||
        e.snippet?.toLowerCase().includes(term)
      )
    );
  }
  
  if (relevantEmails.length === 0 && mentionedCategory) {
    relevantEmails = emails.filter(e => e.categories?.includes(mentionedCategory));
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
