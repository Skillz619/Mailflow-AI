// ==========================================
// MAILFLOW CONFIGURATION
// ==========================================

export const CONFIG = {
  // Google OAuth Configuration
  GOOGLE_CLIENT_ID: '992504995990-kcdc1543k49pn3fh8808ih6mck74pd91.apps.googleusercontent.com',
  
  // Gmail API Scopes
  SCOPES: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/calendar.events',
  
  // AI API Configuration
  // GEMINI_API_KEY is now read from Vite env: import.meta.env.VITE_GEMINI_API_KEY
  GEMINI_API_KEY: import.meta.env.VITE_GEMINI_API_KEY || '',

  // External Email Intelligence microservice (priority + categories)
  // In Docker, this is overridden via VITE_EMAIL_INTELLIGENCE_API_BASE.
  // For local dev, defaults to http://localhost:8000
  EMAIL_INTELLIGENCE_API_BASE:
    import.meta.env.VITE_EMAIL_INTELLIGENCE_API_BASE || 'http://localhost:8000',
  
  // Gmail Proxy Service (Redis-cached proxy for Gmail API)
  // Set to empty string to disable proxy and use Gmail API directly
  GMAIL_PROXY_URL:
    import.meta.env.VITE_GMAIL_PROXY_URL || 'http://localhost:3001',
  
  // Pagination settings
  EMAILS_PER_PAGE: 25,
  MAX_EMAILS_TO_FETCH: 500,
  
  // Optimization: Batch processing settings
  BATCH_SIZE: 5,  // Number of emails to fetch details for in parallel (reduced to avoid rate limits)
  INITIAL_LOAD: 25, // Load first batch quickly for immediate display

  // Background sync interval (in milliseconds) for automatic refresh
  // of the inbox (and the currently selected folder, where applicable).
  // Set to 0 or null to disable automatic polling.
  AUTO_REFRESH_MS: 30000,

  // How many emails to send to the intelligence service when loading
  // to avoid overloading the model/API.
  INTELLIGENCE_MAX_EMAILS: 200,
  INTELLIGENCE_BATCH_SIZE: 10,
  
  // AI categorization keywords (fallback when intelligence service is unavailable)
  CATEGORIES: {
    urgent: ['urgent', 'asap', 'immediately', 'critical', 'emergency', 'deadline today', 'action required', 'time sensitive'],
    important: ['important', 'priority', 'attention', 'required', 'must', 'essential', 'crucial'],
    work: ['meeting', 'project', 'report', 'team', 'office', 'colleague', 'manager', 'deadline', 'review', 'schedule', 'presentation', 'client', 'invoice', 'contract'],
    personal: ['family', 'friend', 'birthday', 'dinner', 'weekend', 'vacation', 'trip', 'personal', 'mom', 'dad', 'brother', 'sister'],
    promotions: ['sale', 'discount', 'offer', 'deal', 'promo', 'save', 'limited time', 'exclusive', 'free shipping', 'coupon', 'clearance', '%off', 'buy now'],
    social: ['linkedin', 'twitter', 'facebook', 'instagram', 'notification', 'mentioned', 'tagged', 'comment', 'follow', 'connection', 'invite'],
    updates: ['update', 'notification', 'alert', 'reminder', 'confirm', 'verify', 'account', 'password', 'security', 'change'],
    finance: ['bank', 'payment', 'invoice', 'receipt', 'transaction', 'statement', 'credit', 'debit', 'transfer', 'balance', 'tax', 'investment'],
    newsletters: ['newsletter', 'subscribe', 'unsubscribe', 'weekly', 'digest', 'roundup', 'edition', 'issue'],
    spam: ['winner', 'congratulations', 'claim', 'prize', 'lottery', 'inheritance', 'nigerian', 'prince', 'million dollars']
  }
};