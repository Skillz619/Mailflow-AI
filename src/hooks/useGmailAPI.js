import { useState, useCallback, useEffect } from 'react';
import { CONFIG } from '../config';
import { useEmail } from '../context/EmailContext';
import { parseEmailHeaders, extractSenderName, extractEmail, categorizeEmail } from '../utils/helpers';

let tokenClient = null;
let gapiInited = false;
let gisInited = false;

export function useGmailAPI() {
  const { state, dispatch, showToast } = useEmail();
  const [isInitialized, setIsInitialized] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState({ loaded: 0, total: 0 });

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

  // Initialize GIS
  const initializeGis = useCallback(() => {
    if (gisInited) return;
    
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      scope: CONFIG.SCOPES,
      callback: handleTokenResponse
    });
    
    gisInited = true;
    checkInitialization();
  }, []);

  const checkInitialization = () => {
    if (gapiInited && gisInited) {
      setIsInitialized(true);
    }
  };

  const handleTokenResponse = async (response) => {
    if (response.error) {
      console.error('Token error:', response);
      return;
    }
    
    await fetchUserProfile();
    await fetchAllEmails();
  };

  // Sign in
  const signIn = useCallback(() => {
    if (!tokenClient) {
      showToast('Google Sign-in not initialized', 'error');
      return;
    }
    
    if (window.gapi.client.getToken() === null) {
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } else {
      tokenClient.requestAccessToken({ prompt: '' });
    }
  }, [showToast]);

  // Sign out
  const signOut = useCallback(() => {
    const token = window.gapi.client.getToken();
    if (token) {
      window.google.accounts.oauth2.revoke(token.access_token);
      window.gapi.client.setToken('');
    }
    dispatch({ type: 'LOGOUT' });
  }, [dispatch]);

  // Fetch user profile
  const fetchUserProfile = async () => {
    try {
      const response = await window.gapi.client.gmail.users.getProfile({ userId: 'me' });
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
        const peopleData = await peopleResponse.json();
        if (peopleData.names?.[0]) {
          name = peopleData.names[0].displayName;
        }
        if (peopleData.photos?.[0]) {
          picture = peopleData.photos[0].url;
        }
      } catch (e) {
        console.log('Could not fetch people data');
      }
      
      dispatch({ type: 'SET_USER', payload: { email, name, picture } });
    } catch (error) {
      console.error('Error fetching profile:', error);
      showToast('Error fetching profile', 'error');
    }
  };

  // OPTIMIZED: Fetch email details in parallel using Promise.all
  const fetchEmailDetailsBatch = async (messageIds) => {
    try {
      const promises = messageIds.map(id => 
        window.gapi.client.gmail.users.messages.get({
          userId: 'me',
          id: id,
          format: 'full'
        }).then(response => response.result).catch(() => null)
      );
      
      const results = await Promise.all(promises);
      const emails = [];
      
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
          emails.push(email);
        } catch (e) {
          console.error('Error parsing email:', e);
        }
      }
      
      return emails;
    } catch (error) {
      console.error('Batch fetch error:', error);
      return [];
    }
  };

  // OPTIMIZED: Fetch ALL emails with progressive loading
  const fetchAllEmails = async () => {
    dispatch({ type: 'SET_LOADING', payload: true });
    setLoadingProgress({ loaded: 0, total: 0 });
    
    try {
      // Step 1: Get ALL message IDs first (fast operation)
      const allMessageIds = [];
      let pageToken = null;
      
      showToast('Fetching email list...', 'info');
      
      do {
        const response = await window.gapi.client.gmail.users.messages.list({
          userId: 'me',
          maxResults: 500, // Max allowed by API
          pageToken,
          labelIds: ['INBOX']
        });
        
        const messages = response.result.messages || [];
        allMessageIds.push(...messages.map(m => m.id));
        pageToken = response.result.nextPageToken;
        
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
      }
      
      // Final sort and update
      const finalSorted = allEmails.sort((a, b) => new Date(b.date) - new Date(a.date));
      dispatch({ type: 'SET_EMAILS', payload: finalSorted });
      dispatch({ type: 'SET_FILTERED_EMAILS', payload: finalSorted });
      dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(finalSorted.length / CONFIG.EMAILS_PER_PAGE) || 1 });
      
      showToast(`Loaded ${allEmails.length} emails`, 'success');
      
    } catch (error) {
      console.error('Error fetching emails:', error);
      showToast('Error fetching emails', 'error');
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false });
    }
  };

  // Fetch full email body on demand
  const fetchEmailBody = async (emailId) => {
    try {
      const response = await window.gapi.client.gmail.users.messages.get({
        userId: 'me',
        id: emailId,
        format: 'full'
      });
      
      return getEmailBody(response.result.payload);
    } catch (error) {
      console.error('Error fetching email body:', error);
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

  // Toggle star
  const toggleStar = async (emailId) => {
    const email = state.emails.find(e => e.id === emailId);
    if (!email) return;
    
    dispatch({ type: 'TOGGLE_STAR', payload: emailId });
    
    try {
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
    } catch (error) {
      console.error('Error toggling star:', error);
      dispatch({ type: 'TOGGLE_STAR', payload: emailId });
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
    try {
      for (const id of emailIds) {
        await window.gapi.client.gmail.users.messages.delete({
          userId: 'me',
          id
        });
      }
      dispatch({ type: 'PERMANENT_DELETE', payload: emailIds });
      showToast('Permanently deleted', 'success');
    } catch (error) {
      console.error('Error deleting permanently:', error);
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

  // Setup GAPI when script loads
  useEffect(() => {
    const checkAndInit = () => {
      if (window.gapi && !gapiInited) {
        initializeGapi();
      }
      if (window.google?.accounts?.oauth2 && !gisInited) {
        initializeGis();
      }
    };
    
    checkAndInit();
    const interval = setInterval(checkAndInit, 100);
    
    return () => clearInterval(interval);
  }, [initializeGapi, initializeGis]);

  return {
    isInitialized,
    loadingProgress,
    signIn,
    signOut,
    fetchAllEmails,
    fetchEmailBody,
    toggleStar,
    markAsRead,
    markAsUnread,
    moveToTrash,
    restoreFromTrash,
    permanentlyDelete,
    sendEmail,
    archiveEmail
  };
}
