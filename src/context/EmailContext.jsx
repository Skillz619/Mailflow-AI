import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { CONFIG } from '../config';

const EmailContext = createContext();

const initialState = {
  user: null,
  emails: [],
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
};

function emailReducer(state, action) {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.payload, isAuthenticated: !!action.payload };
    case 'SET_EMAILS':
      return { ...state, emails: action.payload };
    case 'SET_TRASH_EMAILS':
      return { ...state, trashEmails: action.payload };
    case 'SET_FILTERED_EMAILS':
      return { ...state, filteredEmails: action.payload };
    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };
    case 'SET_FILTER':
      return { ...state, currentFilter: action.payload, currentPage: 1 };
    case 'SET_PAGE':
      return { ...state, currentPage: action.payload };
    case 'SET_TOTAL_PAGES':
      return { ...state, totalPages: action.payload };
    case 'SET_SEARCH_QUERY':
      return { ...state, searchQuery: action.payload };
    case 'SET_AI_RESPONSE':
      return { ...state, aiResponse: action.payload };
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
    case 'LOGOUT':
      return { ...initialState };
    default:
      return state;
  }
}

export function EmailProvider({ children }) {
  const [state, dispatch] = useReducer(emailReducer, initialState);

  const showToast = useCallback((message, type = 'info') => {
    dispatch({ type: 'SHOW_TOAST', payload: { message, type } });
    setTimeout(() => dispatch({ type: 'HIDE_TOAST' }), 3000);
  }, []);

  const applyFilter = useCallback(() => {
    const { currentFilter, emails, trashEmails, searchQuery } = state;
    
    let filtered;
    if (currentFilter === 'trash') {
      filtered = [...trashEmails];
    } else {
      filtered = [...emails];
      
      switch (currentFilter) {
        case 'inbox':
          break;
        case 'unread':
          filtered = filtered.filter(e => e.unread);
          break;
        case 'starred':
          filtered = filtered.filter(e => e.starred);
          break;
        case 'today':
          const today = new Date().toDateString();
          filtered = filtered.filter(e => new Date(e.date).toDateString() === today);
          break;
        case 'sent':
          filtered = [];
          break;
        default:
          filtered = filtered.filter(e => e.categories?.includes(currentFilter));
      }
    }

    if (searchQuery && searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(e =>
        e.subject?.toLowerCase().includes(query) ||
        e.from?.toLowerCase().includes(query) ||
        e.snippet?.toLowerCase().includes(query)
      );
    }

    dispatch({ type: 'SET_FILTERED_EMAILS', payload: filtered });
    dispatch({ type: 'SET_TOTAL_PAGES', payload: Math.ceil(filtered.length / CONFIG.EMAILS_PER_PAGE) || 1 });
  }, [state.currentFilter, state.emails, state.trashEmails, state.searchQuery]);

  const value = {
    state,
    dispatch,
    showToast,
    applyFilter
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
