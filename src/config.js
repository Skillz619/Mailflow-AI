// ==========================================
// MAILFLOW CONFIGURATION
// ==========================================

export const CONFIG = {
  // Google OAuth Configuration
  GOOGLE_CLIENT_ID: '992504995990-kcdc1543k49pn3fh8808ih6mck74pd91.apps.googleusercontent.com',
  
  // Gmail API Scopes
  SCOPES: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email',
  
  // AI API Configuration
  GEMINI_API_KEY: 'AIzaSyDQTstDYord084ImnWSrzwlwVNllU1L4dc',
  
  // Pagination settings
  EMAILS_PER_PAGE: 25,
  
  // Optimization: Batch processing settings
  BATCH_SIZE: 20,  // Number of emails to fetch details for in parallel
  INITIAL_LOAD: 50, // Load first batch quickly for immediate display
  
  // AI categorization keywords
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