/**
 * Gmail Proxy Service Client
 * Routes Gmail API calls through Redis-cached proxy server
 */

import { CONFIG } from '../config';

const PROXY_BASE_URL = CONFIG.GMAIL_PROXY_URL || 'http://localhost:3001';

// Check if proxy is enabled (empty string means disabled)
const USE_PROXY = !!CONFIG.GMAIL_PROXY_URL && CONFIG.GMAIL_PROXY_URL.trim() !== '';

// Perform initial health check in background (non-blocking)
if (USE_PROXY) {
  // Check proxy availability once on module load (don't await - let it run in background)
  checkProxyHealth().catch(() => {
    // Silently handle - proxy unavailable, will use direct API
  });
}

// Proxy availability cache
let proxyAvailable = null; // null = unknown, true = available, false = unavailable
let lastHealthCheck = 0;
let healthCheckPromise = null; // Promise lock to prevent concurrent health checks
const HEALTH_CHECK_INTERVAL = 30000; // Check every 30 seconds if available
const HEALTH_CHECK_FAILURE_INTERVAL = 300000; // Check every 5 minutes if unavailable (to allow service to start)
const HEALTH_CHECK_TIMEOUT = 2000; // 2 second timeout

/**
 * Check if proxy service is available
 */
async function checkProxyHealth() {
  const now = Date.now();
  
  // Use cached result if recent
  const interval = proxyAvailable === false ? HEALTH_CHECK_FAILURE_INTERVAL : HEALTH_CHECK_INTERVAL;
  if (proxyAvailable !== null && (now - lastHealthCheck) < interval) {
    return proxyAvailable;
  }
  
  // If a health check is already in progress, wait for it
  if (healthCheckPromise) {
    return healthCheckPromise;
  }
  
  // Start new health check
  healthCheckPromise = (async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT);
      
      // Use a silent fetch - browser will still log network errors, but we minimize them
      const response = await fetch(`${PROXY_BASE_URL}/health`, {
        method: 'GET',
        signal: controller.signal,
        // Don't include auth for health check
      }).catch(() => {
        // Network error - proxy not available
        return { ok: false };
      });
      
      clearTimeout(timeoutId);
      proxyAvailable = response.ok;
      lastHealthCheck = Date.now();
      return proxyAvailable;
    } catch (error) {
      // Proxy is not available (connection refused, CORS error, etc.)
      proxyAvailable = false;
      lastHealthCheck = Date.now();
      return false;
    } finally {
      // Clear the promise lock after a short delay to allow reuse
      setTimeout(() => {
        healthCheckPromise = null;
      }, 100);
    }
  })();
  
  return healthCheckPromise;
}

/**
 * Make a request through the proxy or directly to Gmail API
 */
export async function proxyGmailRequest(endpoint, options = {}) {
  const { method = 'GET', accessToken, params = {}, body = null } = options;

  if (!accessToken) {
    throw new Error('Access token required');
  }

  // If proxy is enabled, check if it's available first
  if (USE_PROXY) {
    // Check proxy health (uses cached result if recent)
    const isProxyAvailable = await checkProxyHealth();
    
    if (!isProxyAvailable) {
      // Proxy not available, skip directly to direct API call
      // This prevents ERR_CONNECTION_REFUSED errors in console
      return directGmailRequest(endpoint, options);
    }
    
    try {
      const url = `${PROXY_BASE_URL}/api/gmail/${endpoint}`;
      const config = {
        method,
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      };

      if (method === 'GET' && Object.keys(params).length > 0) {
        const queryString = new URLSearchParams(
          Object.entries(params).reduce((acc, [key, value]) => {
            if (value !== undefined && value !== null) {
              if (Array.isArray(value)) {
                acc[key] = value.join(',');
              } else {
                acc[key] = value;
              }
            }
            return acc;
          }, {})
        ).toString();
        config.url = `${url}?${queryString}`;
      } else {
        config.url = url;
      }

      if (body) {
        config.body = JSON.stringify(body);
      }

      const response = await fetch(config.url, config);
      
      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Unknown error' }));
        throw new Error(error.error || `HTTP ${response.status}`);
      }

      // Handle 204 No Content
      if (response.status === 204) {
        return null;
      }

      return await response.json();
    } catch (error) {
      // Only log if it's not a connection refused error (proxy not running)
      if (!error.message?.includes('Failed to fetch') && !error.message?.includes('ERR_CONNECTION_REFUSED')) {
        console.warn('Proxy request failed, falling back to direct Gmail API:', error);
      }
      // Fallback to direct Gmail API
      return directGmailRequest(endpoint, options);
    }
  }

  // Direct Gmail API call (fallback or when proxy disabled)
  return directGmailRequest(endpoint, options);
}

/**
 * Direct Gmail API request (fallback)
 */
async function directGmailRequest(endpoint, options = {}) {
  const { method = 'GET', accessToken, params = {}, body = null } = options;

  const url = `https://gmail.googleapis.com/gmail/v1/${endpoint}`;
  const config = {
    method,
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    }
  };

  if (method === 'GET' && Object.keys(params).length > 0) {
    const queryString = new URLSearchParams(
      Object.entries(params).reduce((acc, [key, value]) => {
        if (value !== undefined && value !== null) {
          if (Array.isArray(value)) {
            acc[key] = value.join(',');
          } else {
            acc[key] = value;
          }
        }
        return acc;
      }, {})
    ).toString();
    config.url = `${url}?${queryString}`;
  } else {
    config.url = url;
  }

  if (body) {
    config.body = JSON.stringify(body);
  }

  const response = await fetch(config.url, config);
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  if (response.status === 204) {
    return null;
  }

  return await response.json();
}

/**
 * Proxy wrapper for common Gmail API calls
 */
export const gmailProxy = {
  // Get user profile
  getProfile: (userId, accessToken) => 
    proxyGmailRequest(`users/${userId}/profile`, { accessToken }),

  // List messages
  listMessages: (userId, accessToken, params = {}) => 
    proxyGmailRequest(`users/${userId}/messages`, { 
      accessToken, 
      params: {
        maxResults: params.maxResults || 500,
        pageToken: params.pageToken,
        labelIds: params.labelIds,
        q: params.q
      }
    }),

  // Get message
  getMessage: (userId, messageId, accessToken, format = 'full') => 
    proxyGmailRequest(`users/${userId}/messages/${messageId}`, { 
      accessToken, 
      params: { format }
    }),

  // Get labels
  getLabels: (userId, accessToken) => 
    proxyGmailRequest(`users/${userId}/labels`, { accessToken }),

  // Get label
  getLabel: (userId, labelId, accessToken) => 
    proxyGmailRequest(`users/${userId}/labels/${labelId}`, { accessToken }),

  // Modify message
  modifyMessage: (userId, messageId, accessToken, body) => 
    proxyGmailRequest(`users/${userId}/messages/${messageId}/modify`, { 
      accessToken, 
      method: 'POST', 
      body 
    }),

  // Send message
  sendMessage: (userId, accessToken, body) => 
    proxyGmailRequest(`users/${userId}/messages/send`, { 
      accessToken, 
      method: 'POST', 
      body 
    }),

  // Trash message
  trashMessage: (userId, messageId, accessToken) => 
    proxyGmailRequest(`users/${userId}/messages/${messageId}/trash`, { 
      accessToken, 
      method: 'POST' 
    }),

  // Untrash message
  untrashMessage: (userId, messageId, accessToken) => 
    proxyGmailRequest(`users/${userId}/messages/${messageId}/untrash`, { 
      accessToken, 
      method: 'POST' 
    }),

  // Delete message
  deleteMessage: (userId, messageId, accessToken) => 
    proxyGmailRequest(`users/${userId}/messages/${messageId}`, { 
      accessToken, 
      method: 'DELETE' 
    }),
};

