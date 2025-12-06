import { useState, useCallback, useEffect } from 'react';
import { CONFIG } from '../config';
import { useEmail } from '../context/EmailContext';
import { parseEmailHeaders, extractSenderName, extractEmail, categorizeEmail } from '../utils/helpers';
import { enrichEmailsWithIntelligence } from '../utils/emailIntelligenceService';
import {
  initEmailCache,
  getCachedEmails,
  cacheEmails,
  getLastSyncTime,
  setLastSyncTime,
  updateCachedEmail,
  deleteCachedEmail,
  clearCachedFolder,
} from '../utils/emailCache';

let tokenClient = null;
let gapiInited = false;
let gisInited = false;

export function useGmailAPI() {
  const { state, dispatch, showToast } = useEmail();
  const [isInitialized, setIsInitialized] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState({ loaded: 0, total: 0 });
  const [cacheInitialized, setCacheInitialized] = useState(false);

  const applyUserPriority = (email) => {
    const userKeywords = state.priorityKeywords || [];
    if (!userKeywords.length) return;

    const text = `${email.subject || ''} ${email.snippet || ''}`.toLowerCase();
    const matched = userKeywords.some((kw) =>
      text.includes(kw.toLowerCase()),
    );

    if (matched) {
      email.priority = 'high';
      email.categories = Array.from(
        new Set([...(email.categories || []), 'important']),
      );
    }
  };

  // Helper to get action type for label
  const getActionTypeForLabel = (labelType) => {
    const map = {
      sent: 'SET_SENT_EMAILS',
      drafts: 'SET_DRAFT_EMAILS',
      spam: 'SET_SPAM_EMAILS',
      all: 'SET_ALL_EMAILS',
      trash: 'SET_TRASH_EMAILS',
      inbox: 'SET_EMAILS',
    };
    return map[labelType];
  };

  // Initialize GAPI
  const initializeGapi = useCallback(async () => {
    if (gapiInited) return;
    
    try {
      await new Promise((resolve) => {
        window.gapi.load('client', resolve);
      });
      
      await window.gapi.client.init({
        apiKey: '',
        discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest']
      });
      
      gapiInited = true;
      checkInitialization();
    } catch (error) {
      console.error('Error initializing GAPI:', error);
    }
  }, []);

  // Fetch user profile
  const fetchUserProfile = async () => {
    try {
      const response = await retryWithBackoff(() =>
        window.gapi.client.gmail.users.getProfile({ userId: 'me' })
      );
      const email = response.result.emailAddress;
      
      let name = email.split('@')[0];
      let picture = null;
      
      try {
        const peopleResponse = await fetch(
          'https://people.googleapis.com/v1/people/me?personFields=names,photos',
          {
            headers: {
              Authorization: `Bearer ${window.gapi.client.getToken().access_token}`
            }
          }
        );
        
        // Only proceed if response is OK (not 403 or other errors)
        if (peopleResponse.ok) {
          const peopleData = await peopleResponse.json();
          if (peopleData.names?.[0]) {
            name = peopleData.names[0].displayName;
          }
          if (peopleData.photos?.[0]) {
            picture = peopleData.photos[0].url;
          }
        } else if (peopleResponse.status === 403) {
          // People API permission not granted - this is fine, we'll use email as name
          console.log('People API permission not available, using email as name');
        }
      } catch (e) {
        // Silently fail - People API is optional
        console.log('Could not fetch people data (optional)');
      }
      
      dispatch({ type: 'SET_USER', payload: { email, name, picture } });
      // Store login state in localStorage for persistence
      try {
        localStorage.setItem('mailflow_authenticated', 'true');
      } catch (e) {
        console.warn('Could not save auth state to localStorage:', e);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
      // Don't auto-logout on profile fetch errors - might be temporary
      if (isAuthError(error)) {
        console.warn('Auth error fetching profile - will retry on next action');
        // Don't show error toast immediately - might be temporary
      } else {
        showToast('Error fetching profile. Please try again.', 'error');
      }
    }
  };

  // Check if error is a 403 authentication error
  const isAuthError = (error) => {
    return (
      error?.status === 403 ||
      error?.result?.error?.code === 403 ||
      error?.result?.error?.status === 'PERMISSION_DENIED' ||
      error?.result?.error?.message?.toLowerCase().includes('insufficient') ||
      error?.result?.error?.message?.toLowerCase().includes('permission')
    );
  };

  // Initialize GIS - will be redefined after handleTokenResponse
  let initializeGis;

  const checkInitialization = () => {
    if (gapiInited && gisInited) {
      setIsInitialized(true);
    }
  };

  // Initialize cache on mount
  useEffect(() => {
    initEmailCache()
      .then(() => {
        setCacheInitialized(true);
        console.log('✅ Email cache ready');
      })
      .catch((err) => {
        console.warn('⚠️ Cache initialization failed:', err);
        setCacheInitialized(false);
      });
  }, []);

  // Update cache when emails are modified
  const updateEmailInCache = async (emailId, updates) => {
    if (cacheInitialized) {
      try {
        await updateCachedEmail(emailId, updates);
      } catch (error) {
        console.warn('Failed to update cache:', error);
      }
    }
  };

  // Delete email from cache
  const removeEmailFromCache = async (emailId) => {
    if (cacheInitialized) {
      try {
        await deleteCachedEmail(emailId);
      } catch (error) {
        console.warn('Failed to delete from cache:', error);
      }
    }
  };

  // Sign in
  const signIn = useCallback(() => {
    if (!tokenClient) {
      showToast('Google Sign-in not initialized', 'error');
      return;
    }
    
    // Check if token already exists and is valid
    const existingToken = window.gapi.client.getToken();
    if (existingToken) {
      // Check if token is expired
      const now = Math.floor(Date.now() / 1000);
      if (existingToken.expires_at && existingToken.expires_at < now) {
        console.log('Token expired, requesting new one');
        tokenClient.requestAccessToken({ prompt: 'consent' });
      } else {
        // Token exists and is valid, just restore the session
        console.log('Token exists and is valid, restoring session...');
        handleTokenResponse({ access_token: existingToken.access_token });
      }
    } else {
      // No token, request new one
      tokenClient.requestAccessToken({ prompt: 'consent' });
    }
  }, [showToast]);

  // Sign out - explicit user action
  const signOut = useCallback(() => {
    const token = window.gapi.client.getToken();
    if (token) {
      try {
        window.google.accounts.oauth2.revoke(token.access_token);
      } catch (e) {
        console.warn('Error revoking token:', e);
      }
      window.gapi.client.setToken('');
    }
    
    // Clear cache on logout (optional - you might want to keep it)
    // clearAllCache().catch(console.error);
    
    // Clear login state from localStorage
    try {
      localStorage.removeItem('mailflow_authenticated');
    } catch (e) {
      console.warn('Could not clear auth state from localStorage:', e);
    }
    
    dispatch({ type: 'LOGOUT' });
    showToast('Signed out successfully', 'success');
  }, [dispatch, showToast]);

  // Handle authentication errors - DO NOT auto-logout, only log the error
  // User must explicitly click logout button to sign out
  const handleAuthError = (error, context = '') => {
    if (isAuthError(error)) {
      console.warn(`Authentication error${context ? ` in ${context}` : ''}:`, error);
      // Don't automatically log out - just log the error
      // User can manually sign out if needed
      return true; // Indicates auth error was detected
    }
    return false;
  };

  // Retry helper with exponential backoff for 429 errors
  // Parses retry-after header from Gmail API error response
  const retryWithBackoff = async (fn, maxRetries = 3, delay = 1000) => {
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn();
      } catch (error) {
        // Don't auto-logout on retry failures - just throw the error
        // Auth errors will be handled by the calling function if needed
        
        if (error.status === 429 && i < maxRetries - 1) {
          // Try to parse retry-after from error message
          let waitTime = delay * Math.pow(2, i);
          
          try {
            // Gmail API returns retry-after in the error message
            const errorBody = error.body || error.result?.error?.message || '';
            const retryAfterMatch = errorBody.match(/Retry after ([^\s]+)/i);
            if (retryAfterMatch) {
              const retryAfterDate = new Date(retryAfterMatch[1]);
              const now = new Date();
              const waitMs = Math.max(0, retryAfterDate.getTime() - now.getTime());
              if (waitMs > 0) {
                waitTime = waitMs;
              }
            }
          } catch (e) {
            // If parsing fails, use exponential backoff
          }
          
          // Cap wait time at 5 minutes
          waitTime = Math.min(waitTime, 5 * 60 * 1000);
          
          console.warn(`Rate limited (429), retrying in ${Math.round(waitTime / 1000)}s...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        }
        throw error;
      }
    }
  };

  // OPTIMIZED: Fetch email details in smaller batches with delays to avoid rate limits
  const fetchEmailDetailsBatch = async (messageIds) => {
    try {
      const emails = [];
      const batchSize = CONFIG.BATCH_SIZE || 5;
      
      // Process in smaller sub-batches with delays to avoid rate limiting
      for (let i = 0; i < messageIds.length; i += batchSize) {
        const batch = messageIds.slice(i, i + batchSize);
        
        const promises = batch.map(id => 
          retryWithBackoff(() => 
            window.gapi.client.gmail.users.messages.get({
              userId: 'me',
              id: id,
              format: 'full'
            }).then(response => response.result)
          ).catch(() => null)
        );
        
        const results = await Promise.all(promises);
        
        // Process results
        for (const detail of results) {
          if (!detail) continue;
          
          try {
            const headers = parseEmailHeaders(detail.payload?.headers);
            const fromFull = headers.from || '';
            const senderName = extractSenderName(fromFull);
            const senderEmail = extractEmail(fromFull);
            
            const email = {
              id: detail.id,
              threadId: detail.threadId,
              from: senderName || 'Unknown',
              email: senderEmail || '',
              subject: headers.subject || '(No Subject)',
              snippet: detail.snippet || '',
              date: new Date(headers.date || parseInt(detail.internalDate) || Date.now()),
              unread: detail.labelIds?.includes('UNREAD') || false,
              starred: detail.labelIds?.includes('STARRED') || false,
              labels: detail.labelIds || [],
              body: getEmailBody(detail.payload)
            };
            
            email.categories = categorizeEmail(email);
            applyUserPriority(email);
            
            // Set default priority if none exists (fallback until AI enrichment)
            if (!email.priority) {
              const content = `${email.subject} ${email.snippet}`.toLowerCase();
              if (content.includes('urgent') || content.includes('asap') || content.includes('critical') || content.includes('emergency')) {
                email.priority = 'high';
              } else if (content.includes('important') || email.categories?.includes('important')) {
                email.priority = 'medium';
              } else {
                email.priority = 'low';
              }
            }
            
            emails.push(email);
          } catch (e) {
            console.error('Error parsing email:', e);
          }
        }
        
        // Add delay between batches to avoid rate limiting (except for last batch)
        if (i + batchSize < messageIds.length) {
          await new Promise(resolve => setTimeout(resolve, 300)); // 300ms delay between batches
        }
      }
      
      // Optionally enrich with external Email Intelligence service
      await enrichEmailsWithIntelligence(emails);
      return emails;
    } catch (error) {
      console.error('Batch fetch error:', error);
      return [];
    }
  };

  // OPTIMIZED: Fetch email details for a specific label in smaller batches with delays
  const fetchEmailDetailsByLabel = async (messageIds, labelType) => {
    try {
      const emails = [];
      const batchSize = CONFIG.BATCH_SIZE || 5;
      
      // Process in smaller sub-batches with delays to avoid rate limiting
      for (let i = 0; i < messageIds.length; i += batchSize) {
        const batch = messageIds.slice(i, i + batchSize);
        
        const promises = batch.map((id) =>
          retryWithBackoff(() =>
            window.gapi.client.gmail.users.messages
              .get({
                userId: 'me',
                id,
                format: 'full',
              })
              .then((response) => response.result)
          ).catch(() => null),
        );

        const results = await Promise.all(promises);

      for (const detail of results) {
        if (!detail) continue;

        try {
          const headers = parseEmailHeaders(detail.payload?.headers);

          // For sent emails, use "To" as primary recipient; for others use "From"
          let fromFull;
          if (labelType === 'sent') {
            fromFull = headers.to || headers.from;
          } else {
            fromFull = headers.from || headers.to;
          }

          const senderName = extractSenderName(fromFull);
          const senderEmail = extractEmail(fromFull);

          const email = {
            id: detail.id,
            threadId: detail.threadId,
            from: senderName || 'Unknown',
            email: senderEmail || '',
            subject: headers.subject || '(No Subject)',
            snippet: detail.snippet || '',
            date: new Date(headers.date || parseInt(detail.internalDate) || Date.now()),
            unread: detail.labelIds?.includes('UNREAD') || false,
            starred: detail.labelIds?.includes('STARRED') || false,
            labels: detail.labelIds || [],
            body: getEmailBody(detail.payload),
          };

          email.categories = categorizeEmail(email);
          applyUserPriority(email);
          
          // Set default priority if none exists (fallback until AI enrichment)
          if (!email.priority) {
            const content = `${email.subject} ${email.snippet}`.toLowerCase();
            if (content.includes('urgent') || content.includes('asap') || content.includes('critical') || content.includes('emergency')) {
              email.priority = 'high';
            } else if (content.includes('important') || email.categories?.includes('important')) {
              email.priority = 'medium';
            } else {
              email.priority = 'low';
            }
          }
          
          emails.push(email);
        } catch (e) {
          console.error('Error parsing email for label', labelType, e);
        }
      }
      
      // Add delay between batches to avoid rate limiting (except for last batch)
      if (i + batchSize < messageIds.length) {
        await new Promise(resolve => setTimeout(resolve, 300)); // 300ms delay between batches
      }
    }

      // Optionally enrich with external Email Intelligence service
      await enrichEmailsWithIntelligence(emails);
      return emails;
    } catch (error) {
      console.error('Batch fetch error for label', labelType, error);
      return [];
    }
  };

  // Load from cache first, then sync incrementally
  const loadFromCacheAndSync = async () => {
    try {
      // Step 1: Load from cache instantly
      const cachedEmails = await getCachedEmails('inbox', CONFIG.MAX_EMAILS_TO_FETCH);
      
      if (cachedEmails.length > 0) {
        console.log(`📦 Loading ${cachedEmails.length} emails from cache...`);
        dispatch({ type: 'SET_EMAILS', payload: cachedEmails });
        dispatch({ type: 'SET_FILTERED_EMAILS', payload: cachedEmails });
        dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(cachedEmails.length / CONFIG.EMAILS_PER_PAGE) || 1 });
        showToast(`Loaded ${cachedEmails.length} emails from cache`, 'success');
      }
      
      // Step 2: Sync incrementally in background (only new emails)
      await syncEmailsIncremental('inbox');
      
    } catch (error) {
      console.error('Error loading from cache:', error);
      // Fallback to full fetch
      await fetchAllEmails();
    }
  };

  // Incremental sync - only fetch emails since last sync
  const syncEmailsIncremental = async (folder = 'inbox') => {
    if (!cacheInitialized) {
      return; // Skip if cache not available
    }

    try {
      const lastSync = await getLastSyncTime(folder);
      const labelMap = {
        inbox: 'INBOX',
        sent: 'SENT',
        spam: 'SPAM',
        trash: 'TRASH',
        drafts: 'DRAFT',
        all: null, // All mail uses empty labelIds
      };
      const labelId = labelMap[folder];

      // Get message IDs since last sync
      const query = lastSync ? `after:${Math.floor(lastSync / 1000)}` : '';
      const allMessageIds = [];
      let pageToken = null;

      do {
        const listParams = {
          userId: 'me',
          maxResults: 500,
          pageToken,
        };

        if (folder === 'all') {
          // All mail - no labelIds
        } else if (labelId) {
          listParams.labelIds = [labelId];
        }

        if (query) {
          listParams.q = query; // Only emails after last sync
        }

        const response = await retryWithBackoff(() =>
          window.gapi.client.gmail.users.messages.list(listParams)
        );
        const messages = response.result.messages || [];
        allMessageIds.push(...messages.map(m => m.id));
        pageToken = response.result.nextPageToken;
        
        // Add small delay between pagination requests to avoid rate limiting
        if (pageToken && allMessageIds.length < CONFIG.MAX_EMAILS_TO_FETCH) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      } while (pageToken && allMessageIds.length < CONFIG.MAX_EMAILS_TO_FETCH);

      if (allMessageIds.length === 0) {
        console.log(`✅ No new emails for ${folder}`);
        await setLastSyncTime(folder);
        return;
      }

      console.log(`🔄 Syncing ${allMessageIds.length} new emails for ${folder}...`);

      // Fetch new emails using appropriate function
      let newEmails = [];
      if (folder === 'inbox') {
        newEmails = await fetchEmailDetailsBatch(allMessageIds);
      } else {
        newEmails = await fetchEmailDetailsByLabel(allMessageIds, folder);
      }
      
      if (newEmails.length > 0) {
        // Cache new emails
        await cacheEmails(newEmails, folder);
        
        // Update state with merged emails
        const cachedEmails = await getCachedEmails(folder);
        const sorted = cachedEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        const dispatchMap = {
          inbox: 'SET_EMAILS',
          sent: 'SET_SENT_EMAILS',
          spam: 'SET_SPAM_EMAILS',
          trash: 'SET_TRASH_EMAILS',
          drafts: 'SET_DRAFT_EMAILS',
          all: 'SET_ALL_EMAILS',
        };
        
        if (dispatchMap[folder]) {
          dispatch({ type: dispatchMap[folder], payload: sorted });
        }
        
        console.log(`✅ Synced ${newEmails.length} new emails for ${folder}`);
      }

      // Update sync timestamp
      await setLastSyncTime(folder);

    } catch (error) {
      console.error('Error syncing emails:', error);
      // Don't show error toast for sync failures (background operation)
    }
  };


  // Load inbox emails - always from cache first, then sync incrementally
  const loadInboxEmails = async (forceRefresh = false) => {
    // If cache is available, load from cache first
    if (cacheInitialized && !forceRefresh) {
      const cachedEmails = await getCachedEmails('inbox', CONFIG.MAX_EMAILS_TO_FETCH);
      if (cachedEmails.length > 0) {
        console.log(`📦 Loading ${cachedEmails.length} emails from cache...`);
        const sorted = cachedEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
        dispatch({ type: 'SET_EMAILS', payload: sorted });
        dispatch({ type: 'SET_FILTERED_EMAILS', payload: sorted });
        dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(sorted.length / CONFIG.EMAILS_PER_PAGE) || 1 });
        showToast(`Loaded ${sorted.length} emails from cache`, 'success');
        
        // Sync incrementally in background (only new emails)
        syncEmailsIncremental('inbox').catch(console.error);
        return;
      }
    }
    
    // No cache or force refresh - do incremental sync (only new emails)
    if (cacheInitialized) {
      await syncEmailsIncremental('inbox');
    } else {
      // Fallback: full fetch only if cache is not available
      await fetchAllEmailsFull();
    }
  };

  // OPTIMIZED: Fetch ALL emails with progressive loading (only used as fallback when cache unavailable)
  const fetchAllEmailsFull = async () => {
    dispatch({ type: 'SET_LOADING', payload: true });
    setLoadingProgress({ loaded: 0, total: 0 });
    
    try {
      // Step 1: Get ALL message IDs first (fast operation)
      const allMessageIds = [];
      let pageToken = null;
      
      showToast('Fetching email list...', 'info');
      
      do {
        const response = await retryWithBackoff(() =>
          window.gapi.client.gmail.users.messages.list({
            userId: 'me',
            maxResults: 500, // Max allowed by API
            pageToken,
            labelIds: ['INBOX']
          })
        );
        
        const messages = response.result.messages || [];
        allMessageIds.push(...messages.map(m => m.id));
        pageToken = response.result.nextPageToken;
        
        // Add small delay between pagination requests to avoid rate limiting
        if (pageToken) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      } while (pageToken);
      
      const totalEmails = allMessageIds.length;
      setLoadingProgress({ loaded: 0, total: totalEmails });
      showToast(`Found ${totalEmails} emails. Loading...`, 'info');
      
      // Step 2: Fetch details in parallel batches
      const allEmails = [];
      const batchSize = CONFIG.BATCH_SIZE;
      
      // Process first batch immediately for quick display
      const firstBatch = allMessageIds.slice(0, CONFIG.INITIAL_LOAD);
      const firstBatchEmails = await fetchEmailDetailsBatch(firstBatch);
      allEmails.push(...firstBatchEmails);
      
      // Update UI immediately with first batch
      const sortedInitial = allEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
      dispatch({ type: 'SET_EMAILS', payload: sortedInitial });
      dispatch({ type: 'SET_FILTERED_EMAILS', payload: sortedInitial });
      dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(sortedInitial.length / CONFIG.EMAILS_PER_PAGE) || 1 });
      setLoadingProgress({ loaded: allEmails.length, total: totalEmails });
      
      // Continue loading remaining emails in background
      const remainingIds = allMessageIds.slice(CONFIG.INITIAL_LOAD);
      
      for (let i = 0; i < remainingIds.length; i += batchSize) {
        const batch = remainingIds.slice(i, i + batchSize);
        const batchEmails = await fetchEmailDetailsBatch(batch);
        allEmails.push(...batchEmails);
        
        // Update progress and UI periodically
        setLoadingProgress({ loaded: allEmails.length, total: totalEmails });
        
        // Update state every few batches to show progress
        if ((i + batchSize) % (batchSize * 3) === 0 || i + batchSize >= remainingIds.length) {
          const sorted = [...allEmails].sort((a, b) => new Date(b.date) - new Date(a.date));
          dispatch({ type: 'SET_EMAILS', payload: sorted });
          dispatch({ type: 'SET_FILTERED_EMAILS', payload: sorted });
          dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(sorted.length / CONFIG.EMAILS_PER_PAGE) || 1 });
        }
        
        // Add delay between batches to avoid rate limiting (429 errors)
        // Only delay if not the last batch
        if (i + batchSize < remainingIds.length) {
          await new Promise(resolve => setTimeout(resolve, 200)); // 200ms delay between batches
        }
      }
      
      // Final sort and update
      const finalSorted = allEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
      dispatch({ type: 'SET_EMAILS', payload: finalSorted });
      dispatch({ type: 'SET_FILTERED_EMAILS', payload: finalSorted });
      dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(finalSorted.length / CONFIG.EMAILS_PER_PAGE) || 1 });
      
      showToast(`Loaded ${allEmails.length} emails`, 'success');
      
      // Cache all emails
      if (cacheInitialized) {
        await cacheEmails(allEmails, 'inbox');
      }
      
    } catch (error) {
      console.error('Error fetching emails:', error);
      // Don't auto-logout on errors
      if (isAuthError(error)) {
        handleAuthError(error, 'fetchAllEmails');
        showToast('Authentication error. Please try signing in again.', 'error');
      } else {
        showToast('Error fetching emails. Please try again.', 'error');
      }
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false });
    }
  };

  // Legacy function - now uses cache-first approach
  const fetchAllEmails = async () => {
    await loadInboxEmails(false);
  };

  // Fetch full email body on demand
  const fetchEmailBody = async (emailId) => {
    try {
      const response = await retryWithBackoff(() =>
        window.gapi.client.gmail.users.messages.get({
          userId: 'me',
          id: emailId,
          format: 'full'
        })
      );
      
      return getEmailBody(response.result.payload);
    } catch (error) {
      // Handle auth errors
      if (isAuthError(error)) {
        handleAuthError(error, 'fetchEmailBody');
        return '';
      }
      // Silently handle other 403 errors (insufficient permissions) - don't spam console
      if (error?.result?.error?.code === 403) {
        console.warn(`Cannot fetch email body for ${emailId}: Insufficient permissions`);
      } else {
        console.error('Error fetching email body:', error);
      }
      return '';
    }
  };

  // Get email body from payload
  const getEmailBody = (payload) => {
    if (!payload) return '';
    
    if (payload.body?.data) {
      return decodeBase64(payload.body.data);
    }
    
    if (payload.parts) {
      for (const part of payload.parts) {
        if (part.mimeType === 'text/plain' && part.body?.data) {
          return decodeBase64(part.body.data);
        }
        if (part.mimeType === 'text/html' && part.body?.data) {
          return decodeBase64(part.body.data);
        }
        if (part.parts) {
          const nested = getEmailBody(part);
          if (nested) return nested;
        }
      }
    }
    
    return '';
  };

  const decodeBase64 = (data) => {
    try {
      return decodeURIComponent(escape(atob(data.replace(/-/g, '+').replace(/_/g, '/'))));
    } catch {
      try {
        return atob(data.replace(/-/g, '+').replace(/_/g, '/'));
      } catch {
        return '';
      }
    }
  };

  // Fetch folder counts using Gmail label metadata (fast, no per-message calls)
  const fetchFolderCounts = async () => {
    try {
      const labelMap = {
        inbox: 'INBOX',
        starred: 'STARRED',
        sent: 'SENT',
        drafts: 'DRAFT',
        spam: 'SPAM',
        trash: 'TRASH',
      };

      const counts = {};

      // Fetch label counts sequentially with delays to avoid rate limiting
      for (const [key, labelId] of Object.entries(labelMap)) {
        try {
          const res = await retryWithBackoff(() =>
            window.gapi.client.gmail.users.labels.get({
              userId: 'me',
              id: labelId,
            })
          );
          // messagesTotal includes all messages with this label
          counts[key] = res.result.messagesTotal || 0;
          
          // Add delay between requests to avoid rate limiting (except for last one)
          const isLast = key === Object.keys(labelMap)[Object.keys(labelMap).length - 1];
          if (!isLast) {
            await new Promise(resolve => setTimeout(resolve, 200)); // 200ms delay
          }
        } catch (e) {
          // Silently handle auth errors - don't break, just skip this label
          if (isAuthError(e)) {
            console.warn(`Auth error fetching label ${labelId}, skipping`);
            // Don't auto-logout for folder count errors
            continue; // Try other labels
          }
          // For rate limit errors, log but continue with other labels
          if (e.status === 429) {
            console.warn(`Rate limited fetching label ${labelId}, skipping`);
            continue;
          }
          console.error('Error fetching label count for', labelId, e);
        }
      }

      // Approximate All Mail count by using INBOX total if available
      if (counts.inbox && !counts.all) {
        counts.all = counts.inbox;
      }

      dispatch({ type: 'SET_FOLDER_COUNTS', payload: counts });
    } catch (error) {
      console.error('Error fetching folder counts:', error);
    }
  };

  // Handle token response - defined after all dependencies
  const handleTokenResponse = useCallback(async (response) => {
    if (response.error) {
      console.error('Token error:', response);
      if (response.error === 'access_denied') {
        showToast('Access denied. Please grant all required permissions.', 'error');
      } else {
        showToast('Authentication failed. Please try again.', 'error');
      }
      return;
    }

    // Verify token is valid before proceeding
    if (!response.access_token) {
      showToast('Invalid authentication token. Please sign in again.', 'error');
      return;
    }

    try {
      // Add delays between initial requests to avoid rate limiting
      await fetchUserProfile();
      
      // Small delay before loading emails
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // Load from cache first for instant display
      if (cacheInitialized) {
        await loadFromCacheAndSync();
      } else {
        await loadInboxEmails(false);
      }
      
      // Delay before fetching folder counts
      await new Promise(resolve => setTimeout(resolve, 500));
      
      await fetchFolderCounts();
    } catch (error) {
      console.error('Error after authentication:', error);
      // Don't auto-logout on initial auth - let user try again
      if (isAuthError(error)) {
        showToast('Authentication failed. Please try signing in again.', 'error');
      } else if (error.status === 429) {
        showToast('Rate limit exceeded. Please wait a moment and refresh.', 'warning');
      }
    }
  }, [cacheInitialized, showToast, fetchUserProfile, loadFromCacheAndSync, loadInboxEmails, fetchFolderCounts, isAuthError]);

  // Re-define initializeGis with handleTokenResponse dependency
  initializeGis = useCallback(() => {
    if (gisInited) return;
    
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      scope: CONFIG.SCOPES,
      callback: handleTokenResponse,
      // Enable offline access to persist tokens
      ux_mode: 'popup',
    });
    
    gisInited = true;
    checkInitialization();
  }, [handleTokenResponse]);

  // Toggle star
  const toggleStar = async (emailId) => {
    const email = state.emails.find(e => e.id === emailId);
    if (!email) return;
    
    dispatch({ type: 'TOGGLE_STAR', payload: emailId });
    
    try {
      const newStarredState = !email.starred;
      if (email.starred) {
        await window.gapi.client.gmail.users.messages.modify({
          userId: 'me',
          id: emailId,
          resource: { removeLabelIds: ['STARRED'] }
        });
      } else {
        await window.gapi.client.gmail.users.messages.modify({
          userId: 'me',
          id: emailId,
          resource: { addLabelIds: ['STARRED'] }
        });
      }
      // Update cache
      await updateEmailInCache(emailId, { starred: newStarredState });
    } catch (error) {
      console.error('Error toggling star:', error);
      dispatch({ type: 'TOGGLE_STAR', payload: emailId }); // Revert on error
    }
  };

  // Mark as read
  const markAsRead = async (emailIds) => {
    try {
      for (const id of emailIds) {
        await window.gapi.client.gmail.users.messages.modify({
          userId: 'me',
          id,
          resource: { removeLabelIds: ['UNREAD'] }
        });
        // Update cache
        await updateEmailInCache(id, { unread: false });
      }
      dispatch({ type: 'MARK_AS_READ', payload: emailIds });
      showToast('Marked as read', 'success');
    } catch (error) {
      console.error('Error marking as read:', error);
      showToast('Error marking emails', 'error');
    }
  };

  // Mark as unread
  const markAsUnread = async (emailIds) => {
    try {
      for (const id of emailIds) {
        await window.gapi.client.gmail.users.messages.modify({
          userId: 'me',
          id,
          resource: { addLabelIds: ['UNREAD'] }
        });
        // Update cache
        await updateEmailInCache(id, { unread: true });
      }
      dispatch({ type: 'MARK_AS_UNREAD', payload: emailIds });
      showToast('Marked as unread', 'success');
    } catch (error) {
      console.error('Error marking as unread:', error);
      showToast('Error marking emails', 'error');
    }
  };

  // Move to trash
  const moveToTrash = async (emailIds) => {
    try {
      for (const id of emailIds) {
        await window.gapi.client.gmail.users.messages.trash({
          userId: 'me',
          id
        });
        // Update cache - move to trash folder
        await updateEmailInCache(id, { folder: 'trash' });
      }
      dispatch({ type: 'MOVE_TO_TRASH', payload: emailIds });
      showToast('Moved to trash', 'success');
    } catch (error) {
      console.error('Error moving to trash:', error);
      showToast('Error deleting emails', 'error');
    }
  };

  // Restore from trash
  const restoreFromTrash = async (emailId) => {
    try {
      await window.gapi.client.gmail.users.messages.untrash({
        userId: 'me',
        id: emailId
      });
      dispatch({ type: 'RESTORE_FROM_TRASH', payload: emailId });
      showToast('Email restored', 'success');
    } catch (error) {
      console.error('Error restoring email:', error);
      showToast('Error restoring email', 'error');
    }
  };

  // Permanently delete
  const permanentlyDelete = async (emailIds) => {
    const successfullyDeleted = [];

    for (const id of emailIds) {
      try {
        await window.gapi.client.gmail.users.messages.delete({
          userId: 'me',
          id,
        });
        successfullyDeleted.push(id);
        // Remove from cache
        await removeEmailFromCache(id);
      } catch (error) {
        console.error('Error deleting permanently for id', id, error);
      }
    }

    if (successfullyDeleted.length > 0) {
      dispatch({ type: 'PERMANENT_DELETE', payload: successfullyDeleted });
      showToast(
        successfullyDeleted.length === emailIds.length
          ? 'Permanently deleted'
          : `Deleted ${successfullyDeleted.length} emails. Some could not be deleted in Gmail.`,
        successfullyDeleted.length === emailIds.length ? 'success' : 'warning',
      );
    } else {
      showToast('Error deleting emails', 'error');
    }
  };

  // FIXED: Send email with proper encoding
  const sendEmail = async (to, cc, subject, body) => {
    try {
      // Build email headers
      const headers = [
        `From: ${state.user.email}`,
        `To: ${to}`,
        `Subject: ${subject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: 7bit',
        '',
        body
      ];
      
      if (cc && cc.trim()) {
        headers.splice(2, 0, `Cc: ${cc}`);
      }
      
      const emailContent = headers.join('\r\n');
      
      // Proper base64url encoding
      const base64EncodedEmail = btoa(unescape(encodeURIComponent(emailContent)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      
      const response = await window.gapi.client.gmail.users.messages.send({
        userId: 'me',
        resource: {
          raw: base64EncodedEmail
        }
      });
      
      if (response.status === 200) {
        showToast('Email sent successfully!', 'success');
        return true;
      } else {
        throw new Error('Failed to send');
      }
    } catch (error) {
      console.error('Error sending email:', error);
      showToast(`Failed to send email: ${error.message || 'Unknown error'}`, 'error');
      return false;
    }
  };

  // Archive email
  const archiveEmail = async (emailId) => {
    try {
      await window.gapi.client.gmail.users.messages.modify({
        userId: 'me',
        id: emailId,
        resource: { removeLabelIds: ['INBOX'] }
      });
      
      dispatch({ type: 'SET_EMAILS', payload: state.emails.filter(e => e.id !== emailId) });
      showToast('Email archived', 'success');
    } catch (error) {
      console.error('Error archiving email:', error);
      showToast('Error archiving email', 'error');
    }
  };

  // Fetch emails by label (for sent, drafts, spam, all mail) - WITH CACHING
  const fetchEmailsByLabel = async (labelType) => {
    console.log('Fetching emails for label:', labelType);
    
    // Load from cache first for instant display
    if (cacheInitialized) {
      try {
        const cachedEmails = await getCachedEmails(labelType, CONFIG.MAX_EMAILS_TO_FETCH);
        if (cachedEmails.length > 0) {
          const actionType = getActionTypeForLabel(labelType);
          if (actionType) {
            dispatch({ type: actionType, payload: cachedEmails });
            console.log(`📦 Loaded ${cachedEmails.length} cached emails for ${labelType}`);
            // Continue to sync in background
          }
        }
      } catch (error) {
        console.warn('Error loading from cache:', error);
      }
    }
    
    dispatch({ type: 'SET_LOADING', payload: true });
    
    try {
      let labelIds = [];
      let actionType = '';
      
      switch (labelType) {
        case 'sent':
          labelIds = ['SENT'];
          actionType = 'SET_SENT_EMAILS';
          break;
        case 'drafts':
          labelIds = ['DRAFT'];
          actionType = 'SET_DRAFT_EMAILS';
          break;
        case 'spam':
          labelIds = ['SPAM'];
          actionType = 'SET_SPAM_EMAILS';
          break;
        case 'all':
          labelIds = []; // Empty means all mail
          actionType = 'SET_ALL_EMAILS';
          break;
        case 'trash':
          labelIds = ['TRASH'];
          actionType = 'SET_TRASH_EMAILS';
          break;
        default:
          console.log('Unknown label type:', labelType);
          dispatch({ type: 'SET_LOADING', payload: false });
          return;
      }
      
      console.log('Using label IDs:', labelIds);

      // Incremental sync if cache is available
      if (cacheInitialized) {
        await syncEmailsIncremental(labelType);
        dispatch({ type: 'SET_LOADING', payload: false });
        return;
      }

      // Fallback: Full fetch when cache unavailable
      // Step 1: Collect message IDs for this label up to MAX_EMAILS_TO_FETCH
      const allMessageIds = [];
      let pageToken = null;

      do {
        const listParams = {
          userId: 'me',
          maxResults: 500,
          pageToken,
        };

        if (labelIds.length > 0) {
          listParams.labelIds = labelIds;
        }

        const response = await retryWithBackoff(() =>
          window.gapi.client.gmail.users.messages.list(listParams)
        );
        const messages = response.result.messages || [];

        if (messages.length === 0 && !pageToken) {
          console.log(`No messages found for ${labelType}`);
          break;
        }
        
        // Add small delay between pagination requests to avoid rate limiting
        if (pageToken) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        allMessageIds.push(...messages.map((m) => m.id));
        pageToken = response.result.nextPageToken;
      } while (pageToken && allMessageIds.length < CONFIG.MAX_EMAILS_TO_FETCH);

      const limitedIds = allMessageIds.slice(0, CONFIG.MAX_EMAILS_TO_FETCH);

      if (limitedIds.length === 0) {
        dispatch({ type: actionType, payload: [] });
        showToast(`No ${labelType} emails found`, 'info');
        dispatch({ type: 'SET_LOADING', payload: false });
        return;
      }

      // Step 2: Fetch details for all IDs in fast parallel batches
      const batchSize = CONFIG.BATCH_SIZE;
      const allEmails = [];

      for (let i = 0; i < limitedIds.length; i += batchSize) {
        const batchIds = limitedIds.slice(i, i + batchSize);
        const batchEmails = await fetchEmailDetailsByLabel(batchIds, labelType);
        allEmails.push(...batchEmails);
        
        // Cache batch
        if (cacheInitialized) {
          await cacheEmails(batchEmails, labelType);
        }
      }

      // Sort newest first for a production-quality folder view
      const sorted = allEmails.sort((a, b) => new Date(b.date) - new Date(a.date));

      console.log(`Fetched ${sorted.length} emails for ${labelType}, dispatching ${actionType}`);
      dispatch({ type: actionType, payload: sorted });
      
      // Update sync timestamp
      if (cacheInitialized) {
        await setLastSyncTime(labelType);
      }

      if (sorted.length > 0) {
        showToast(`Loaded ${sorted.length} ${labelType} emails`, 'success');
      } else {
        showToast(`No ${labelType} emails found`, 'info');
      }
    } catch (error) {
      console.error(`Error fetching ${labelType} emails:`, error);
      showToast(`Error fetching ${labelType} emails: ${error.message}`, 'error');
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false });
    }
  };

  // Setup GAPI when script loads
  useEffect(() => {
    const checkAndInit = () => {
      if (window.gapi && !gapiInited) {
        initializeGapi();
      }
      if (window.google?.accounts?.oauth2 && !gisInited && initializeGis) {
        initializeGis();
      }
    };
    
    checkAndInit();
    const interval = setInterval(checkAndInit, 100);
    
    return () => clearInterval(interval);
  }, [initializeGapi, initializeGis]);

  // Restore session on mount - silently request token if user was previously authenticated
  useEffect(() => {
    // Early returns - don't include in dependency array
    if (!isInitialized || !window.gapi?.client) return;
    if (state.isAuthenticated) return; // Already authenticated, skip
    if (!tokenClient) return; // Token client not ready yet
    
    // Check if user was previously authenticated
    const wasAuthenticated = localStorage.getItem('mailflow_authenticated') === 'true';
    
    if (!wasAuthenticated) return; // User wasn't logged in before
    
    console.log('🔄 User was previously authenticated, attempting to restore session...');
    
    // Wait a bit for Google's library to be fully ready
    const restoreSession = async () => {
      try {
        // Wait for Google's library to potentially restore tokens
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Check if token already exists
        let token = window.gapi.client.getToken();
        
        if (!token) {
          // No token found, try to get one silently (without popup)
          console.log('📝 No token found, requesting silently with prompt: none...');
          
          // Request token silently - this will call handleTokenResponse if successful
          // If it fails (user not logged in), it will just not call the callback
          if (tokenClient) {
            tokenClient.requestAccessToken({ prompt: 'none' });
            
            // Wait a bit to see if token was set
            await new Promise(resolve => setTimeout(resolve, 1000));
            token = window.gapi.client.getToken();
          }
          
          if (!token) {
            console.log('⚠️ Silent token request failed - user needs to sign in again');
            // User needs to sign in again - clear the flag
            localStorage.removeItem('mailflow_authenticated');
            return;
          }
        }
        
        // Check if token is expired
        const now = Math.floor(Date.now() / 1000);
        if (token.expires_at && token.expires_at < now) {
          console.log('⚠️ Token expired, requesting new one...');
          // Token expired, request a new one (will show popup if needed)
          if (tokenClient) {
            tokenClient.requestAccessToken({ prompt: 'consent' });
          }
          return;
        }
        
        console.log('✅ Token found, restoring session...');
        // Token exists and is valid, restore session
        await fetchUserProfile();
        console.log('✅ Session restored successfully');
        
        // Load emails from cache if available
        if (cacheInitialized) {
          const cachedEmails = await getCachedEmails('inbox', CONFIG.MAX_EMAILS_TO_FETCH);
          if (cachedEmails.length > 0) {
            dispatch({ type: 'SET_EMAILS', payload: cachedEmails });
            dispatch({ type: 'SET_FILTERED_EMAILS', payload: cachedEmails });
            dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(cachedEmails.length / CONFIG.EMAILS_PER_PAGE) || 1 });
            console.log(`📦 Restored ${cachedEmails.length} emails from cache`);
          }
          // Sync incrementally in background
          syncEmailsIncremental('inbox').catch(console.error);
        } else {
          // Cache not ready, load emails normally
          fetchAllEmails().catch(console.error);
        }
        // Fetch folder counts
        fetchFolderCounts().catch(console.error);
      } catch (error) {
        console.error('Error restoring session:', error);
        if (isAuthError(error)) {
          // Auth error - clear the flag so user can sign in again
          localStorage.removeItem('mailflow_authenticated');
        }
      }
    };
    
    // Wait a bit for everything to be ready
    const timeoutId = setTimeout(restoreSession, 500);
    return () => clearTimeout(timeoutId);
    // Fixed: Only include stable dependencies - tokenClient is module-level, not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInitialized, state.isAuthenticated]);

  // Automatic background sync of inbox (and, when applicable,
  // the currently selected folder) so users don't need to click
  // refresh manually.
  useEffect(() => {
    if (!isInitialized || !state.isAuthenticated) return;
    if (!CONFIG.AUTO_REFRESH_MS) return;

    const intervalMs = CONFIG.AUTO_REFRESH_MS;

    const tick = async () => {
      // Avoid overlapping syncs if a manual or previous sync is running
      if (state.isLoading) return;
      try {
        // Use incremental sync for better performance
        if (cacheInitialized) {
          await syncEmailsIncremental('inbox');
          
          const folder = state.currentFilter;
          const labelFolders = ['sent', 'drafts', 'spam', 'all', 'trash'];
          if (labelFolders.includes(folder)) {
            await syncEmailsIncremental(folder);
          }
        } else {
          // Fallback to full fetch if cache unavailable
          await fetchAllEmails();
          const folder = state.currentFilter;
          const labelFolders = ['sent', 'drafts', 'spam', 'all', 'trash'];
          if (labelFolders.includes(folder)) {
            await fetchEmailsByLabel(folder);
          }
        }
      } catch (e) {
        console.error('Background sync error:', e);
      }
    };

    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [isInitialized, state.isAuthenticated, state.isLoading, state.currentFilter, cacheInitialized]);

  return {
    isInitialized,
    loadingProgress,
    signIn,
    signOut,
    fetchAllEmails,
    loadInboxEmails,
    fetchEmailsByLabel,
    fetchEmailBody,
    toggleStar,
    markAsRead,
    markAsUnread,
    moveToTrash,
    restoreFromTrash,
    permanentlyDelete,
    sendEmail,
    archiveEmail,
    fetchFolderCounts,
    syncEmailsIncremental,
    loadFromCacheAndSync,
  };
}
