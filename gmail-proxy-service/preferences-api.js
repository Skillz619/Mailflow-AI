/**
 * User Preferences API
 * Handles storing and retrieving user preferences from PostgreSQL
 * Syncs with IndexedDB on frontend
 */

import pkg from 'pg';
const { Client } = pkg;
import dotenv from 'dotenv';

dotenv.config();

let pgClient = null;
let isPostgreSQLEnabled = false;

/**
 * Initialize PostgreSQL connection
 * Exported for server startup initialization
 */
export async function initPostgreSQL() {
  if (pgClient) return pgClient;
  if (!isPostgreSQLEnabled) {
    // Check if PostgreSQL is configured
    const hasConfig = process.env.DATABASE_URL || 
      (process.env.DB_HOST && process.env.DB_USER && process.env.DB_PASSWORD);
    
    if (!hasConfig) {
      console.warn('⚠️ PostgreSQL not configured. Preferences will use IndexedDB only.');
      return null;
    }
  }

  let connectionString = process.env.DATABASE_URL || 
    `postgresql://${process.env.DB_USER || 'postgres'}:${process.env.DB_PASSWORD || 'postgres'}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'mailflow'}`;

  // For Supabase and cloud databases, ensure sslmode is set correctly
  const isCloudDB = process.env.DATABASE_URL?.includes('supabase') || 
                    process.env.DATABASE_URL?.includes('pooler') ||
                    process.env.DB_SSL === 'true';
  
  if (isCloudDB && !connectionString.includes('sslmode=')) {
    // Add sslmode if not present
    connectionString += (connectionString.includes('?') ? '&' : '?') + 'sslmode=require';
  }

  try {
    // Configure SSL for cloud databases (like Supabase)
    // Supabase requires SSL but uses self-signed certs, so we need to accept them
    const sslConfig = isCloudDB
      ? { 
          rejectUnauthorized: false  // Accept self-signed certificates for Supabase
        } 
      : false;
    
    pgClient = new Client({
      connectionString,
      ssl: sslConfig,
    });

    await pgClient.connect();
    console.log('✅ PostgreSQL connected');
    isPostgreSQLEnabled = true;

    // Create tables if they don't exist
    await createTables();
    
    return pgClient;
  } catch (error) {
    console.error('❌ PostgreSQL connection failed:', error);
    console.warn('⚠️ Continuing without PostgreSQL. Preferences will use IndexedDB only.');
    isPostgreSQLEnabled = false;
    return null;
  }
}

/**
 * Create database tables
 */
async function createTables() {
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS user_preferences (
      user_email VARCHAR(255) PRIMARY KEY,
      emails_with_scheduled_meetings JSONB DEFAULT '[]'::jsonb,
      priority_keywords JSONB DEFAULT '[]'::jsonb,
      last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      version INTEGER DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_user_preferences_email ON user_preferences(user_email);
    CREATE INDEX IF NOT EXISTS idx_user_preferences_updated ON user_preferences(last_updated);
  `;

  try {
    await pgClient.query(createTableQuery);
    console.log('✅ User preferences table created/verified');
  } catch (error) {
    console.error('Error creating tables:', error);
    throw error;
  }
}

/**
 * Get user preferences from PostgreSQL
 */
export async function getUserPreferences(userEmail) {
  try {
    const client = await initPostgreSQL();
    if (!client) {
      return null; // PostgreSQL not available, return null (frontend will use IndexedDB)
    }
    
    const normalizedEmail = userEmail.toLowerCase().trim();

    const result = await client.query(
      'SELECT * FROM user_preferences WHERE user_email = $1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const row = result.rows[0];
    return {
      emailsWithScheduledMeetings: row.emails_with_scheduled_meetings || [],
      priorityKeywords: row.priority_keywords || [],
      lastUpdated: row.last_updated,
      version: row.version || 1,
    };
  } catch (error) {
    console.error('Error getting user preferences:', error);
    throw error;
  }
}

/**
 * Save user preferences to PostgreSQL
 */
export async function saveUserPreferences(userEmail, preferences) {
  try {
    const client = await initPostgreSQL();
    if (!client) {
      return { success: false, error: 'PostgreSQL not available' };
    }
    
    const normalizedEmail = userEmail.toLowerCase().trim();

    const { emailsWithScheduledMeetings = [], priorityKeywords = [], version = 1 } = preferences;

    const query = `
      INSERT INTO user_preferences (user_email, emails_with_scheduled_meetings, priority_keywords, version, last_updated)
      VALUES ($1, $2::jsonb, $3::jsonb, $4, CURRENT_TIMESTAMP)
      ON CONFLICT (user_email) 
      DO UPDATE SET 
        emails_with_scheduled_meetings = EXCLUDED.emails_with_scheduled_meetings,
        priority_keywords = EXCLUDED.priority_keywords,
        version = EXCLUDED.version + 1,
        last_updated = CURRENT_TIMESTAMP
      RETURNING version, last_updated
    `;

    const result = await client.query(query, [
      normalizedEmail,
      JSON.stringify(emailsWithScheduledMeetings),
      JSON.stringify(priorityKeywords),
      version,
    ]);

    return {
      success: true,
      version: result.rows[0].version,
      lastUpdated: result.rows[0].last_updated,
    };
  } catch (error) {
    console.error('Error saving user preferences:', error);
    throw error;
  }
}

/**
 * Update only scheduled meetings
 */
export async function updateScheduledMeetings(userEmail, emailIds) {
  const prefs = await getUserPreferences(userEmail);
  const updatedPrefs = {
    emailsWithScheduledMeetings: Array.isArray(emailIds) ? emailIds : Array.from(emailIds),
    priorityKeywords: prefs?.priorityKeywords || [],
    version: prefs?.version || 1,
  };
  return saveUserPreferences(userEmail, updatedPrefs);
}

/**
 * Update only priority keywords
 */
export async function updatePriorityKeywords(userEmail, keywords) {
  const prefs = await getUserPreferences(userEmail);
  const updatedPrefs = {
    emailsWithScheduledMeetings: prefs?.emailsWithScheduledMeetings || [],
    priorityKeywords: keywords,
    version: prefs?.version || 1,
  };
  return saveUserPreferences(userEmail, updatedPrefs);
}

/**
 * Get last updated timestamp for conflict resolution
 */
export async function getLastUpdated(userEmail) {
  try {
    const client = await initPostgreSQL();
    if (!client) {
      return null; // PostgreSQL not available
    }
    
    const normalizedEmail = userEmail.toLowerCase().trim();

    const result = await client.query(
      'SELECT last_updated, version FROM user_preferences WHERE user_email = $1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return {
      lastUpdated: result.rows[0].last_updated,
      version: result.rows[0].version,
    };
  } catch (error) {
    console.error('Error getting last updated:', error);
    return null;
  }
}

