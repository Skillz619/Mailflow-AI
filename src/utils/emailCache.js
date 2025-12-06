/**
 * Email Cache Manager using IndexedDB
 * Stores emails locally to reduce API calls and improve performance
 */

const DB_NAME = 'MailflowEmailCache';
const DB_VERSION = 2; // Incremented to add userPreferences store
const STORE_EMAILS = 'emails';
const STORE_METADATA = 'metadata';
const STORE_USER_PREFS = 'userPreferences';

let db = null;
let initPromise = null; // Track initialization promise to prevent multiple initializations

/**
 * Initialize IndexedDB database
 */
export async function initEmailCache() {
  // If already initialized, return existing database
  if (db) {
    return Promise.resolve(db);
  }
  
  // If initialization is in progress, return the existing promise
  if (initPromise) {
    return initPromise;
  }
  
  // Start new initialization
  initPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      console.error('Failed to open IndexedDB:', request.error);
      initPromise = null; // Reset on error
      reject(request.error);
    };

    request.onsuccess = () => {
      db = request.result;
      console.log('✅ Email cache database initialized');
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      const oldVersion = event.oldVersion;

      // Create emails store
      if (!database.objectStoreNames.contains(STORE_EMAILS)) {
        const emailStore = database.createObjectStore(STORE_EMAILS, { keyPath: 'id' });
        emailStore.createIndex('date', 'date', { unique: false });
        emailStore.createIndex('folder', 'folder', { unique: false });
        emailStore.createIndex('priority', 'priority', { unique: false });
        emailStore.createIndex('lastSynced', 'lastSynced', { unique: false });
      }

      // Create metadata store (for sync timestamps, etc.)
      if (!database.objectStoreNames.contains(STORE_METADATA)) {
        database.createObjectStore(STORE_METADATA, { keyPath: 'key' });
      }

      // Create user preferences store (for per-user state persistence)
      // Only create if upgrading from version 1 or if it doesn't exist
      if (oldVersion < 2 && !database.objectStoreNames.contains(STORE_USER_PREFS)) {
        const prefsStore = database.createObjectStore(STORE_USER_PREFS, { keyPath: 'userEmail' });
        prefsStore.createIndex('userEmail', 'userEmail', { unique: true });
      }
    };
  });
  
  return initPromise;
}

/**
 * Get database instance
 */
function getDB() {
  if (!db) {
    throw new Error('Database not initialized. Call initEmailCache() first.');
  }
  return db;
}

/**
 * Store emails in cache
 */
export async function cacheEmails(emails, folder = 'inbox') {
  if (!emails || emails.length === 0) return;

  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readwrite');
  const store = transaction.objectStore(STORE_EMAILS);

  const now = Date.now();
  const promises = emails.map((email) => {
    const emailData = {
      ...email,
      folder,
      lastSynced: now,
      cachedAt: now,
    };
    return store.put(emailData);
  });

  await Promise.all(promises);
  console.log(`✅ Cached ${emails.length} emails for folder: ${folder}`);
}

/**
 * Get cached emails for a folder
 */
export async function getCachedEmails(folder = 'inbox', limit = null) {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readonly');
  const store = transaction.objectStore(STORE_EMAILS);
  const index = store.index('folder');

  return new Promise((resolve, reject) => {
    const request = index.getAll(folder);
    
    request.onsuccess = () => {
      let emails = request.result || [];
      
      // Sort by date (newest first)
      emails.sort((a, b) => {
        const dateA = new Date(a.date || 0).getTime();
        const dateB = new Date(b.date || 0).getTime();
        return dateB - dateA;
      });

      if (limit) {
        emails = emails.slice(0, limit);
      }

      console.log(`📦 Loaded ${emails.length} cached emails for folder: ${folder}`);
      resolve(emails);
    };

    request.onerror = () => {
      console.error('Error loading cached emails:', request.error);
      resolve([]); // Return empty array on error
    };
  });
}

/**
 * Get last sync timestamp for a folder
 */
export async function getLastSyncTime(folder = 'inbox') {
  const database = getDB();
  const transaction = database.transaction([STORE_METADATA], 'readonly');
  const store = transaction.objectStore(STORE_METADATA);

  return new Promise((resolve) => {
    const request = store.get(`lastSync_${folder}`);
    
    request.onsuccess = () => {
      const result = request.result;
      resolve(result ? result.value : null);
    };

    request.onerror = () => {
      resolve(null);
    };
  });
}

/**
 * Set last sync timestamp for a folder
 */
export async function setLastSyncTime(folder = 'inbox', timestamp = null) {
  const database = getDB();
  const transaction = database.transaction([STORE_METADATA], 'readwrite');
  const store = transaction.objectStore(STORE_METADATA);

  const value = timestamp || Date.now();
  await store.put({ key: `lastSync_${folder}`, value });
}

/**
 * Update email in cache (e.g., after marking as read, changing priority)
 */
export async function updateCachedEmail(emailId, updates) {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readwrite');
  const store = transaction.objectStore(STORE_EMAILS);

  return new Promise((resolve, reject) => {
    const getRequest = store.get(emailId);
    
    getRequest.onsuccess = () => {
      const email = getRequest.result;
      if (email) {
        const updated = { ...email, ...updates, lastSynced: Date.now() };
        const putRequest = store.put(updated);
        putRequest.onsuccess = () => resolve(updated);
        putRequest.onerror = () => reject(putRequest.error);
      } else {
        resolve(null);
      }
    };

    getRequest.onerror = () => reject(getRequest.error);
  });
}

/**
 * Delete email from cache
 */
export async function deleteCachedEmail(emailId) {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readwrite');
  const store = transaction.objectStore(STORE_EMAILS);

  return new Promise((resolve, reject) => {
    const request = store.delete(emailId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Clear all cached emails for a folder
 */
export async function clearCachedFolder(folder = 'inbox') {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readwrite');
  const store = transaction.objectStore(STORE_EMAILS);
  const index = store.index('folder');

  return new Promise((resolve, reject) => {
    const request = index.openCursor(folder);
    
    request.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };

    request.onerror = () => reject(request.error);
  });
}

/**
 * Get cache statistics
 */
export async function getCacheStats() {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS], 'readonly');
  const store = transaction.objectStore(STORE_EMAILS);

  return new Promise((resolve) => {
    const request = store.count();
    
    request.onsuccess = () => {
      resolve({
        totalEmails: request.result,
        sizeEstimate: 'N/A', // IndexedDB doesn't provide size directly
      });
    };

    request.onerror = () => {
      resolve({ totalEmails: 0, sizeEstimate: 'N/A' });
    };
  });
}

/**
 * Clear all cached data (use with caution!)
 */
export async function clearAllCache() {
  const database = getDB();
  const transaction = database.transaction([STORE_EMAILS, STORE_METADATA], 'readwrite');
  
  await Promise.all([
    transaction.objectStore(STORE_EMAILS).clear(),
    transaction.objectStore(STORE_METADATA).clear(),
  ]);
  
  console.log('🗑️ All cache cleared');
}

