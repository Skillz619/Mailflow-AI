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
      
      // Try to get more user info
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

  // Fetch all emails
  const fetchAllEmails = async () => {
    dispatch({ type: 'SET_LOADING', payload: true });
    
    try {
      const allEmails = [];
      let pageToken = null;
      let fetchCount = 0;
      
      do {
        const response = await window.gapi.client.gmail.users.messages.list({
          userId: 'me',
          maxResults: 100,
          pageToken,
          labelIds: ['INBOX']
        });
        
        const messages = response.result.messages || [];
        pageToken = response.result.nextPageToken;
        
        // Fetch details for each message
        for (const msg of messages) {
          try {
            const detail = await window.gapi.client.gmail.users.messages.get({
              userId: 'me',
              id: msg.id,
              format: 'full'
            });
            
            const headers = parseEmailHeaders(detail.result.payload?.headers);
            const fromFull = headers.from;
            const senderName = extractSenderName(fromFull);
            const senderEmail = extractEmail(fromFull);
            
            const email = {
              id: msg.id,
              threadId: detail.result.threadId,
              from: senderName,
              email: senderEmail,
              subject: headers.subject || '(No Subject)',
              snippet: detail.result.snippet || '',
              date: new Date(headers.date || Date.now()),
              unread: detail.result.labelIds?.includes('UNREAD') || false,
              starred: detail.result.labelIds?.includes('STARRED') || false,
              labels: detail.result.labelIds || [],
              body: getEmailBody(detail.result.payload)
            };
            
            email.categories = categorizeEmail(email);
            allEmails.push(email);
          } catch (e) {
            console.error('Error fetching email:', e);
          }
        }
        
        fetchCount += messages.length;
      } while (pageToken && fetchCount < CONFIG.MAX_EMAILS_TO_FETCH);
      
      dispatch({ type: 'SET_EMAILS', payload: allEmails });
      dispatch({ type: 'SET_FILTERED_EMAILS', payload: allEmails });
      dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(allEmails.length / CONFIG.EMAILS_PER_PAGE) || 1 });
      showToast(`Loaded ${allEmails.length} emails`, 'success');
      
    } catch (error) {
      console.error('Error fetching emails:', error);
      showToast('Error fetching emails', 'error');
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false });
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
      return atob(data.replace(/-/g, '+').replace(/_/g, '/'));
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
      dispatch({ type: 'TOGGLE_STAR', payload: emailId }); // Revert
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

  // Send email
  const sendEmail = async (to, cc, subject, body) => {
    try {
      const email = [
        `To: ${to}`,
        `From: ${state.user.email}`,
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
      
      await window.gapi.client.gmail.users.messages.send({
        userId: 'me',
        resource: { raw: rawMessage }
      });
      
      showToast('Email sent successfully!', 'success');
      return true;
    } catch (error) {
      console.error('Error sending email:', error);
      showToast('Failed to send email', 'error');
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
    
    // Check immediately
    checkAndInit();
    
    // Also set up interval to check
    const interval = setInterval(checkAndInit, 100);
    
    return () => clearInterval(interval);
  }, [initializeGapi, initializeGis]);

  return {
    isInitialized,
    signIn,
    signOut,
    fetchAllEmails,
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
