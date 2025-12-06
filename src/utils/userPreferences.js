/**
 * User Preferences Manager using IndexedDB
 * Persists user-specific preferences and state across logouts
 * Tied to user email address for multi-account support
 */

import { initEmailCache } from './emailCache';

const STORE_USER_PREFS = 'userPreferences';

/**
 * Get database instance (uses shared email cache database)
 */
async function getDB() {
  return await initEmailCache();
}

/**
 * Get user preferences key
 */
function getUserPrefsKey(userEmail) {
  if (!userEmail) {
    throw new Error('User email is required');
  }
  return userEmail.toLowerCase().trim();
}

/**
 * Save user preferences
 */
export async function saveUserPreferences(userEmail, preferences) {
  try {
    const database = await getDB();
    const transaction = database.transaction([STORE_USER_PREFS], 'readwrite');
    const store = transaction.objectStore(STORE_USER_PREFS);
    
    const key = getUserPrefsKey(userEmail);
    const prefsData = {
      userEmail: key,
      ...preferences,
      // Only set lastUpdated if not provided (preserve cloud timestamps)
      lastUpdated: preferences.lastUpdated || Date.now(),
    };
    
    await store.put(prefsData);
    console.log('✅ User preferences saved for', userEmail);
    return true;
  } catch (error) {
    console.error('Error saving user preferences:', error);
    return false;
  }
}

/**
 * Load user preferences
 */
export async function loadUserPreferences(userEmail) {
  try {
    const database = await getDB();
    const transaction = database.transaction([STORE_USER_PREFS], 'readonly');
    const store = transaction.objectStore(STORE_USER_PREFS);
    
    const key = getUserPrefsKey(userEmail);
    const request = store.get(key);
    
    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const result = request.result;
        if (result) {
          console.log('✅ User preferences loaded for', userEmail);
          // Remove metadata fields
          const { userEmail: _, lastUpdated: __, ...preferences } = result;
          resolve(preferences);
        } else {
          resolve(null);
        }
      };
      
      request.onerror = () => {
        console.error('Error loading user preferences:', request.error);
        reject(request.error);
      };
    });
  } catch (error) {
    console.error('Error loading user preferences:', error);
    return null;
  }
}

/**
 * Save emails with scheduled meetings
 */
export async function saveScheduledMeetings(userEmail, emailIds) {
  const preferences = {
    emailsWithScheduledMeetings: Array.from(emailIds),
  };
  return saveUserPreferences(userEmail, preferences);
}

/**
 * Load emails with scheduled meetings
 */
export async function loadScheduledMeetings(userEmail) {
  const prefs = await loadUserPreferences(userEmail);
  if (prefs && prefs.emailsWithScheduledMeetings) {
    return new Set(prefs.emailsWithScheduledMeetings);
  }
  return new Set();
}

/**
 * Save priority keywords
 */
export async function savePriorityKeywords(userEmail, keywords) {
  const preferences = {
    priorityKeywords: keywords,
  };
  return saveUserPreferences(userEmail, preferences);
}

/**
 * Load priority keywords
 */
export async function loadPriorityKeywords(userEmail) {
  const prefs = await loadUserPreferences(userEmail);
  return prefs?.priorityKeywords || [];
}

/**
 * Save all user preferences at once
 */
export async function saveAllUserPreferences(userEmail, preferences) {
  return saveUserPreferences(userEmail, preferences);
}

/**
 * Load all user preferences at once (including metadata like lastUpdated)
 */
export async function loadAllUserPreferences(userEmail) {
  try {
    const database = await getDB();
    const transaction = database.transaction([STORE_USER_PREFS], 'readonly');
    const store = transaction.objectStore(STORE_USER_PREFS);
    
    const key = getUserPrefsKey(userEmail);
    const request = store.get(key);
    
    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const result = request.result;
        if (result) {
          console.log('✅ User preferences loaded for', userEmail);
          // Return full data including lastUpdated for sync purposes
          resolve(result);
        } else {
          resolve(null);
        }
      };
      
      request.onerror = () => {
        console.error('Error loading user preferences:', request.error);
        reject(request.error);
      };
    });
  } catch (error) {
    console.error('Error loading all user preferences:', error);
    return null;
  }
}

/**
 * Clear user preferences (on logout or account switch)
 */
export async function clearUserPreferences(userEmail) {
  try {
    const database = await getDB();
    const transaction = database.transaction([STORE_USER_PREFS], 'readwrite');
    const store = transaction.objectStore(STORE_USER_PREFS);
    
    const key = getUserPrefsKey(userEmail);
    await store.delete(key);
    console.log('✅ User preferences cleared for', userEmail);
    return true;
  } catch (error) {
    console.error('Error clearing user preferences:', error);
    return false;
  }
}

