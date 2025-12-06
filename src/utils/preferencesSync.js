/**
 * Preferences Sync Service
 * Syncs between PostgreSQL (cloud), IndexedDB (local), and Redis (server cache)
 * Handles conflict resolution and ensures data consistency
 */

import {
  saveScheduledMeetings,
  loadScheduledMeetings,
  savePriorityKeywords,
  loadPriorityKeywords,
  saveAllUserPreferences,
  loadAllUserPreferences,
} from './userPreferences';

const PROXY_BASE_URL = import.meta.env.VITE_GMAIL_PROXY_URL || 'http://localhost:3001';

/**
 * Get access token from GAPI
 * Uses the same method as useGmailAPI.js
 */
function getAccessToken() {
  try {
    // Check if GAPI is loaded and initialized
    if (!window.gapi?.client) {
      console.warn('GAPI client not initialized yet');
      return null;
    }
    
    const token = window.gapi.client.getToken();
    if (!token || !token.access_token) {
      console.warn('No access token available');
      return null;
    }
    
    return token.access_token;
  } catch (error) {
    console.error('Error getting access token:', error);
    return null;
  }
}

/**
 * Fetch preferences from PostgreSQL (via proxy API)
 */
async function fetchPreferencesFromCloud(userEmail) {
  try {
    const accessToken = getAccessToken();
    if (!accessToken) {
      throw new Error('Not authenticated');
    }

    const response = await fetch(`${PROXY_BASE_URL}/api/preferences/${encodeURIComponent(userEmail)}`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return null; // No preferences yet
      }
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    return data.preferences;
  } catch (error) {
    console.error('Error fetching preferences from cloud:', error);
    throw error;
  }
}

/**
 * Save preferences to PostgreSQL (via proxy API)
 */
async function savePreferencesToCloud(userEmail, preferences) {
  try {
    const accessToken = getAccessToken();
    if (!accessToken) {
      // Silently fail - will retry on next login or when token is available
      console.warn('Cannot sync to cloud: Not authenticated. Will retry later.');
      return { success: false, error: 'Not authenticated' };
    }

    const response = await fetch(`${PROXY_BASE_URL}/api/preferences/${encodeURIComponent(userEmail)}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ preferences }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error saving preferences to cloud:', error);
    throw error;
  }
}

/**
 * Get last updated timestamp from cloud (for conflict resolution)
 */
async function getCloudLastUpdated(userEmail) {
  try {
    const accessToken = getAccessToken();
    if (!accessToken) {
      return null;
    }

    const response = await fetch(`${PROXY_BASE_URL}/api/preferences/${encodeURIComponent(userEmail)}/last-updated`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return {
      lastUpdated: new Date(data.lastUpdated),
      version: data.version,
    };
  } catch (error) {
    console.error('Error getting cloud last updated:', error);
    return null;
  }
}

/**
 * Sync preferences: Cloud → Local (IndexedDB)
 * Called on login to load preferences from cloud
 */
export async function syncFromCloudToLocal(userEmail) {
  try {
    console.log('🔄 Syncing preferences from cloud to local...');
    
    // Fetch from cloud
    const cloudPrefs = await fetchPreferencesFromCloud(userEmail);
    
    if (!cloudPrefs) {
      console.log('ℹ️ No cloud preferences found, using local only');
      return null;
    }

    // Save to IndexedDB (preserve cloud's lastUpdated if available)
    const prefsToSave = {
      emailsWithScheduledMeetings: cloudPrefs.emailsWithScheduledMeetings || [],
      priorityKeywords: cloudPrefs.priorityKeywords || [],
    };
    
    // If cloud has lastUpdated, use it (converted from ISO string to timestamp)
    if (cloudPrefs.lastUpdated) {
      prefsToSave.lastUpdated = new Date(cloudPrefs.lastUpdated).getTime();
    }
    
    await saveAllUserPreferences(userEmail, prefsToSave);

    console.log('✅ Preferences synced from cloud to local');
    return cloudPrefs;
  } catch (error) {
    console.error('Error syncing from cloud to local:', error);
    // Fallback to local if cloud fails
    return await loadAllUserPreferences(userEmail);
  }
}

/**
 * Sync preferences: Local → Cloud
 * Called when preferences change locally
 */
export async function syncFromLocalToCloud(userEmail, preferences) {
  try {
    console.log('🔄 Syncing preferences from local to cloud...');
    
    const result = await savePreferencesToCloud(userEmail, preferences);
    
    if (result.success) {
      console.log('✅ Preferences synced from local to cloud');
      return true;
    } else {
      // Not authenticated or other error - will retry later
      console.log('ℹ️ Cloud sync skipped (will retry on next login)');
      return false;
    }
  } catch (error) {
    console.error('Error syncing from local to cloud:', error);
    return false;
  }
}

/**
 * Conflict resolution: Check if cloud data is newer
 * Returns: 'cloud', 'local', or 'same'
 */
export async function resolveConflict(userEmail, localLastUpdated) {
  try {
    const cloudInfo = await getCloudLastUpdated(userEmail);
    
    if (!cloudInfo) {
      return 'local'; // No cloud data, use local
    }

    if (!localLastUpdated) {
      return 'cloud'; // No local data, use cloud
    }

    const cloudTime = new Date(cloudInfo.lastUpdated).getTime();
    const localTime = new Date(localLastUpdated).getTime();

    if (cloudTime > localTime) {
      return 'cloud'; // Cloud is newer
    } else if (localTime > cloudTime) {
      return 'local'; // Local is newer
    } else {
      return 'same'; // Same timestamp
    }
  } catch (error) {
    console.error('Error resolving conflict:', error);
    return 'local'; // Default to local on error
  }
}

/**
 * Full sync with conflict resolution
 * Called on login to ensure data consistency
 */
export async function fullSync(userEmail) {
  try {
    console.log('🔄 Starting full sync for', userEmail);
    
    // Load local preferences
    const localPrefs = await loadAllUserPreferences(userEmail);
    const localLastUpdated = localPrefs?.lastUpdated;

    // Check for conflicts
    const conflictResolution = await resolveConflict(userEmail, localLastUpdated);

    if (conflictResolution === 'cloud') {
      // Cloud is newer, load from cloud
      console.log('📥 Cloud data is newer, loading from cloud...');
      const cloudPrefs = await syncFromCloudToLocal(userEmail);
      return cloudPrefs;
    } else if (conflictResolution === 'local') {
      // Local is newer, push to cloud
      console.log('📤 Local data is newer, pushing to cloud...');
      if (localPrefs) {
        await syncFromLocalToCloud(userEmail, localPrefs);
      }
      return localPrefs;
    } else {
      // Same, use local (faster)
      console.log('✅ Data is in sync');
      return localPrefs;
    }
  } catch (error) {
    console.error('Error in full sync:', error);
    // Fallback to local
    return await loadAllUserPreferences(userEmail);
  }
}

/**
 * Save with sync: Save locally and sync to cloud
 */
export async function saveWithSync(userEmail, preferences) {
  try {
    // Save to IndexedDB first (fast, local)
    await saveAllUserPreferences(userEmail, preferences);
    
    // Sync to cloud in background (don't wait)
    syncFromLocalToCloud(userEmail, preferences).catch(err => {
      console.error('Background sync failed:', err);
      // Will retry on next login
    });
    
    return true;
  } catch (error) {
    console.error('Error saving with sync:', error);
    return false;
  }
}

/**
 * Update scheduled meetings with sync
 */
export async function updateScheduledMeetingsWithSync(userEmail, emailIds) {
  const prefs = await loadAllUserPreferences(userEmail) || {};
  const updatedPrefs = {
    emailsWithScheduledMeetings: Array.isArray(emailIds) ? emailIds : Array.from(emailIds),
    priorityKeywords: prefs.priorityKeywords || [],
  };
  return saveWithSync(userEmail, updatedPrefs);
}

/**
 * Update priority keywords with sync
 */
export async function updatePriorityKeywordsWithSync(userEmail, keywords) {
  const prefs = await loadAllUserPreferences(userEmail) || {};
  const updatedPrefs = {
    emailsWithScheduledMeetings: prefs.emailsWithScheduledMeetings || [],
    priorityKeywords: keywords,
  };
  return saveWithSync(userEmail, updatedPrefs);
}

