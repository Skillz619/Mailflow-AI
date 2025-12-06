import React, { createContext, useContext, useReducer, useCallback, useEffect } from 'react';
import { CONFIG } from '../config';
import { 
  saveScheduledMeetings, 
  loadScheduledMeetings,
  savePriorityKeywords,
  loadPriorityKeywords,
  loadAllUserPreferences,
  saveAllUserPreferences
} from '../utils/userPreferences';
import {
  fullSync,
  saveWithSync,
  updateScheduledMeetingsWithSync,
  updatePriorityKeywordsWithSync,
} from '../utils/preferencesSync';

const EmailContext = createContext(null);

const initialState = {
  user: null,
  emails: [],
  sentEmails: [],
  draftEmails: [],
  spamEmails: [],
  allEmails: [],
  trashEmails: [],
  filteredEmails: [],
  selectedEmails: new Set(),
  currentFilter: 'inbox',
  currentPage: 1,
  totalPages: 1,
  isLoading: false,
  isAuthenticated: false,
  searchQuery: '',
  aiResponse: null,
  currentEmail: null,
  showComposeModal: false,
  showEmailModal: false,
  showConfirmDialog: false,
  confirmDialogConfig: null,
  toast: null,
  replyTo: null,
  forwardEmail: null,
  folderCounts: null,
  priorityKeywords: [],
  priorityFilter: null, // null, 'high', 'medium', or 'low'
  emailsWithScheduledMeetings: new Set(), // Track emails that have calendar events created
};

function emailReducer(state, action) {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.payload, isAuthenticated: !!action.payload };
    case 'SET_EMAILS':
      return { ...state, emails: action.payload };
    case 'SET_SENT_EMAILS':
      return { ...state, sentEmails: action.payload };
    case 'SET_DRAFT_EMAILS':
      return { ...state, draftEmails: action.payload };
    case 'SET_SPAM_EMAILS':
      return { ...state, spamEmails: action.payload };
    case 'SET_ALL_EMAILS':
      return { ...state, allEmails: action.payload };
    case 'SET_TRASH_EMAILS':
      return { ...state, trashEmails: action.payload };
    case 'SET_FILTERED_EMAILS':
      return { ...state, filteredEmails: action.payload };
    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };
    case 'SET_FILTER':
      // When switching to highPriority, automatically set priority filter to 'high'
      // When switching away, reset priority filter
      const newPriorityFilter = action.payload === 'highPriority' ? 'high' : null;
      return { ...state, currentFilter: action.payload, currentPage: 1, searchQuery: '', aiResponse: null, priorityFilter: newPriorityFilter };
    case 'SET_PAGE':
      return { ...state, currentPage: action.payload };
    case 'SET_TOTAL_PAGES':
      return { ...state, totalPages: action.payload };
    case 'SET_SEARCH_QUERY':
      return { ...state, searchQuery: action.payload };
    case 'SET_AI_RESPONSE':
      return { ...state, aiResponse: action.payload };
    case 'SET_PRIORITY_KEYWORDS':
      return { ...state, priorityKeywords: action.payload };
    case 'SET_PRIORITY_FILTER':
      return { ...state, priorityFilter: action.payload };
    case 'MARK_EMAIL_MEETING_SCHEDULED': {
      const newSet = new Set(state.emailsWithScheduledMeetings);
      newSet.add(action.payload);
      // Save to IndexedDB and sync to cloud
      if (state.user?.email) {
        updateScheduledMeetingsWithSync(state.user.email, newSet).catch(err => {
          console.error('Error saving scheduled meetings:', err);
        });
      }
      return { ...state, emailsWithScheduledMeetings: newSet };
    }
    case 'SET_SCHEDULED_MEETINGS':
      return { ...state, emailsWithScheduledMeetings: action.payload };
    case 'SET_EMAIL_SUMMARY': {
      const { id, summary } = action.payload;
      const updateList = (list = []) =>
        (list || []).map((e) => (e.id === id ? { ...e, summary } : e));

      return {
        ...state,
        emails: updateList(state.emails),
        sentEmails: updateList(state.sentEmails),
        draftEmails: updateList(state.draftEmails),
        spamEmails: updateList(state.spamEmails),
        trashEmails: updateList(state.trashEmails),
        allEmails: updateList(state.allEmails),
        currentEmail:
          state.currentEmail && state.currentEmail.id === id
            ? { ...state.currentEmail, summary }
            : state.currentEmail,
      };
    }
    case 'SET_CURRENT_EMAIL':
      return { ...state, currentEmail: action.payload };
    case 'TOGGLE_EMAIL_SELECTION': {
      const newSelected = new Set(state.selectedEmails);
      if (newSelected.has(action.payload)) {
        newSelected.delete(action.payload);
      } else {
        newSelected.add(action.payload);
      }
      return { ...state, selectedEmails: newSelected };
    }
    case 'SELECT_ALL_EMAILS': {
      const newSelected = new Set(action.payload);
      return { ...state, selectedEmails: newSelected };
    }
    case 'CLEAR_SELECTION':
      return { ...state, selectedEmails: new Set() };
    case 'TOGGLE_STAR': {
      const emails = state.emails.map(e => 
        e.id === action.payload ? { ...e, starred: !e.starred } : e
      );
      return { ...state, emails };
    }
    case 'MARK_AS_READ': {
      const emails = state.emails.map(e => 
        action.payload.includes(e.id) ? { ...e, unread: false } : e
      );
      return { ...state, emails };
    }
    case 'MARK_AS_UNREAD': {
      const emails = state.emails.map(e => 
        action.payload.includes(e.id) ? { ...e, unread: true } : e
      );
      return { ...state, emails };
    }
    case 'MOVE_TO_TRASH': {
      const emailsToTrash = state.emails.filter(e => action.payload.includes(e.id));
      const remainingEmails = state.emails.filter(e => !action.payload.includes(e.id));
      return { 
        ...state, 
        emails: remainingEmails,
        trashEmails: [...state.trashEmails, ...emailsToTrash],
        selectedEmails: new Set()
      };
    }
    case 'RESTORE_FROM_TRASH': {
      const emailToRestore = state.trashEmails.find(e => e.id === action.payload);
      const remainingTrash = state.trashEmails.filter(e => e.id !== action.payload);
      return {
        ...state,
        emails: emailToRestore ? [emailToRestore, ...state.emails] : state.emails,
        trashEmails: remainingTrash
      };
    }
    case 'PERMANENT_DELETE': {
      const remainingTrash = state.trashEmails.filter(e => !action.payload.includes(e.id));
      return { ...state, trashEmails: remainingTrash, selectedEmails: new Set() };
    }
    case 'SHOW_COMPOSE_MODAL':
      return { 
        ...state, 
        showComposeModal: true, 
        replyTo: action.payload?.replyTo || null,
        forwardEmail: action.payload?.forwardEmail || null
      };
    case 'HIDE_COMPOSE_MODAL':
      return { ...state, showComposeModal: false, replyTo: null, forwardEmail: null };
    case 'SHOW_EMAIL_MODAL':
      return { ...state, showEmailModal: true, currentEmail: action.payload };
    case 'HIDE_EMAIL_MODAL':
      return { ...state, showEmailModal: false, currentEmail: null };
    case 'SHOW_CONFIRM_DIALOG':
      return { ...state, showConfirmDialog: true, confirmDialogConfig: action.payload };
    case 'HIDE_CONFIRM_DIALOG':
      return { ...state, showConfirmDialog: false, confirmDialogConfig: null };
    case 'SHOW_TOAST':
      return { ...state, toast: action.payload };
    case 'HIDE_TOAST':
      return { ...state, toast: null };
    case 'SET_FOLDER_COUNTS':
      return {
        ...state,
        folderCounts: { ...(state.folderCounts || {}), ...action.payload },
      };
    case 'LOGOUT':
      // Clear auth state from localStorage
      // Note: We DON'T clear user preferences from IndexedDB - they persist across logouts
      try {
        localStorage.removeItem('mailflow_authenticated');
      } catch (e) {
        console.warn('Could not clear auth state from localStorage:', e);
      }
      return { ...initialState };
    default:
      return state;
  }
}

export function EmailProvider({ children }) {
  if (!children) {
    console.warn('EmailProvider: No children provided');
    return null;
  }
  
  const [state, dispatch] = useReducer(emailReducer, initialState);

  const showToast = useCallback((message, type = 'info') => {
    dispatch({ type: 'SHOW_TOAST', payload: { message, type } });
    setTimeout(() => dispatch({ type: 'HIDE_TOAST' }), 3000);
  }, []);

  // Load user preferences when user is set (with cloud sync)
  useEffect(() => {
    const loadUserPrefs = async () => {
      if (!state.user?.email) return;
      
      try {
        // Full sync: Check cloud vs local, resolve conflicts, load latest
        const prefs = await fullSync(state.user.email);
        
        if (prefs) {
          // Load priority keywords
          if (prefs.priorityKeywords && Array.isArray(prefs.priorityKeywords)) {
            dispatch({ type: 'SET_PRIORITY_KEYWORDS', payload: prefs.priorityKeywords });
          }
          
          // Load scheduled meetings
          if (prefs.emailsWithScheduledMeetings) {
            const meetingsSet = new Set(prefs.emailsWithScheduledMeetings);
            dispatch({ type: 'SET_SCHEDULED_MEETINGS', payload: meetingsSet });
          }
        } else {
          // Fallback to localStorage for backward compatibility
          try {
            const stored = localStorage.getItem('priorityKeywords');
            if (stored) {
              const parsed = JSON.parse(stored);
              if (Array.isArray(parsed)) {
                dispatch({ type: 'SET_PRIORITY_KEYWORDS', payload: parsed });
                // Migrate to IndexedDB and sync to cloud
                await updatePriorityKeywordsWithSync(state.user.email, parsed);
              }
            }
          } catch (e) {
            console.error('Error loading priority keywords from localStorage:', e);
          }
        }
      } catch (e) {
        console.error('Error loading user preferences:', e);
        // Fallback to local only if sync fails
        try {
          const localPrefs = await loadAllUserPreferences(state.user.email);
          if (localPrefs) {
            if (localPrefs.priorityKeywords) {
              dispatch({ type: 'SET_PRIORITY_KEYWORDS', payload: localPrefs.priorityKeywords });
            }
            if (localPrefs.emailsWithScheduledMeetings) {
              dispatch({ type: 'SET_SCHEDULED_MEETINGS', payload: new Set(localPrefs.emailsWithScheduledMeetings) });
            }
          }
        } catch (err) {
          console.error('Error loading local preferences:', err);
        }
      }
    };
    
    loadUserPrefs();
  }, [state.user?.email]);

  const applyFilter = useCallback(() => {
    const {
      currentFilter,
      emails,
      sentEmails,
      draftEmails,
      spamEmails,
      trashEmails,
      allEmails,
      searchQuery,
      aiResponse,
      priorityFilter,
    } = state;

    // Ensure arrays exist with fallback to empty arrays
    const safeEmails = emails || [];
    const safeSentEmails = sentEmails || [];
    const safeDraftEmails = draftEmails || [];
    const safeSpamEmails = spamEmails || [];
    const safeTrashEmails = trashEmails || [];
    const safeAllEmails = allEmails || [];

    let filtered;

    switch (currentFilter) {
      case 'inbox':
        filtered = [...safeEmails];
        break;
      case 'highPriority':
        // Combine high priority emails from all folders
        const allPoolsForHigh = [
          ...safeEmails,
          ...safeSentEmails,
          ...safeDraftEmails,
          ...safeSpamEmails,
          ...safeTrashEmails,
          ...safeAllEmails,
        ];
        // Remove duplicates and filter for high priority
        const seenHighIds = new Set();
        filtered = allPoolsForHigh.filter((e) => {
          if (seenHighIds.has(e.id)) return false;
          seenHighIds.add(e.id);
          return e.priority === 'high';
        });
        break;
      case 'starred':
        // Combine starred emails from inbox, sent, and all mail
        filtered = [
          ...safeEmails.filter((e) => e.starred),
          ...safeSentEmails.filter((e) => e.starred),
          ...safeAllEmails.filter((e) => e.starred),
        ];
        // Remove duplicates based on email ID
        const seenIds = new Set();
        filtered = filtered.filter((e) => {
          if (seenIds.has(e.id)) return false;
          seenIds.add(e.id);
          return true;
        });
        break;
      case 'sent':
        filtered = [...safeSentEmails];
        break;
      case 'drafts':
        filtered = [...safeDraftEmails];
        break;
      case 'scheduled':
        // Scheduled emails are handled by ScheduledEmailsList component
        filtered = [];
        break;
      case 'all':
        filtered = [...safeAllEmails];
        break;
      case 'spam':
        filtered = [...safeSpamEmails];
        break;
      case 'trash':
        filtered = [...safeTrashEmails];
        break;
      case 'unread':
        filtered = safeEmails.filter((e) => e.unread);
        break;
      case 'today':
        // Combine all email pools and filter by today's date
        const today = new Date().toDateString();
        const allPoolsForToday = [
          ...safeEmails,
          ...safeSentEmails,
          ...safeDraftEmails,
          ...safeSpamEmails,
          ...safeTrashEmails,
          ...safeAllEmails,
        ];
        // Remove duplicates by ID
        const seenTodayIds = new Set();
        filtered = allPoolsForToday.filter((e) => {
          if (seenTodayIds.has(e.id)) return false;
          seenTodayIds.add(e.id);
          return new Date(e.date).toDateString() === today;
        });
        break;
      case 'meetings':
        // Filter emails that have scheduled meetings
        const allPoolsForMeetings = [
          ...safeEmails,
          ...safeSentEmails,
          ...safeDraftEmails,
          ...safeSpamEmails,
          ...safeTrashEmails,
          ...safeAllEmails,
        ];
        const seenMeetingIds = new Set();
        filtered = allPoolsForMeetings.filter((e) => {
          if (seenMeetingIds.has(e.id)) return false;
          seenMeetingIds.add(e.id);
          return state.emailsWithScheduledMeetings?.has(e.id);
        });
        break;
      default:
        // AI category filters - apply across all known email pools
        // (inbox, sent, drafts, spam, trash, all mail) and de-duplicate by ID.
        const pools = [
          ...safeEmails,
          ...safeSentEmails,
          ...safeDraftEmails,
          ...safeSpamEmails,
          ...safeTrashEmails,
          ...safeAllEmails,
        ];
        const seenById = new Set();
        filtered = pools.filter((e) => {
          if (!e.categories?.includes(currentFilter)) return false;
          if (seenById.has(e.id)) return false;
          seenById.add(e.id);
          return true;
        });
    }

    // Priority filter (applies to all views)
    if (priorityFilter && priorityFilter !== 'all') {
      filtered = filtered.filter((e) => e.priority === priorityFilter);
    }

    // Text search filter (only for non-AI searches).
    // When aiResponse is set, we assume Header has already applied
    // a custom AI-aware filter and we don't override it here.
    if (searchQuery && searchQuery.trim() && !aiResponse) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (e) =>
          e.subject?.toLowerCase().includes(query) ||
          e.from?.toLowerCase().includes(query) ||
          e.snippet?.toLowerCase().includes(query),
      );
    }

    // Sorting logic
    if (priorityFilter && priorityFilter !== 'all') {
      // When priority filter is active, sort by priority first, then by date (newest first)
      const priorityOrder = { high: 3, medium: 2, low: 1 };
      filtered = [...filtered].sort((a, b) => {
        const pa = priorityOrder[a?.priority] || 0;
        const pb = priorityOrder[b?.priority] || 0;
        if (pa !== pb) return pb - pa;
        const da = new Date(a?.date || 0).getTime();
        const db = new Date(b?.date || 0).getTime();
        return db - da; // Newest first
      });
    } else {
      // When no priority filter, sort by newest first
      filtered = [...filtered].sort((a, b) => {
        const da = new Date(a?.date || 0).getTime();
        const db = new Date(b?.date || 0).getTime();
        return db - da; // Newest first
      });
    }

    dispatch({ type: 'SET_FILTERED_EMAILS', payload: filtered });
    dispatch({
      type: 'SET_TOTAL_PAGES',
      payload: Math.ceil(filtered.length / CONFIG.EMAILS_PER_PAGE) || 1,
    });
    dispatch({ type: 'SET_PAGE', payload: 1 }); // Reset to page 1 when filter changes
  }, [
    state.currentFilter,
    state.emails,
    state.sentEmails,
    state.draftEmails,
    state.spamEmails,
    state.trashEmails,
    state.allEmails,
    state.searchQuery,
    state.priorityFilter,
  ]);

  const updatePriorityKeywords = useCallback(async (keywords) => {
    const cleaned = Array.from(
      new Set(
        (keywords || [])
          .map((k) => k.trim())
          .filter(Boolean),
      ),
    );
    
    // Save to IndexedDB and sync to cloud
    if (state.user?.email) {
      try {
        await updatePriorityKeywordsWithSync(state.user.email, cleaned);
      } catch (e) {
        console.error('Error saving priority keywords:', e);
      }
    }
    
    // Also save to localStorage for backward compatibility
    try {
      localStorage.setItem('priorityKeywords', JSON.stringify(cleaned));
    } catch (e) {
      console.error('Error saving priority keywords to localStorage:', e);
    }
    
    dispatch({ type: 'SET_PRIORITY_KEYWORDS', payload: cleaned });
  }, [state.user?.email]);

  const value = {
    state,
    dispatch,
    showToast,
    applyFilter,
    updatePriorityKeywords,
  };

  return (
    <EmailContext.Provider value={value}>
      {children}
    </EmailContext.Provider>
  );
}

export function useEmail() {
  const context = useContext(EmailContext);
  if (!context) {
    throw new Error('useEmail must be used within an EmailProvider');
  }
  return context;
}
