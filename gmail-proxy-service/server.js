import express from 'express';
import cors from 'cors';
import { createClient } from 'redis';
import axios from 'axios';
import dotenv from 'dotenv';
import {
  initPostgreSQL,
  getUserPreferences,
  saveUserPreferences,
  updateScheduledMeetings,
  updatePriorityKeywords,
  getLastUpdated,
} from './preferences-api.js';

dotenv.config();

const app = express();
const PORT = process.env.PROXY_PORT || 3001;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Redis client
let redisClient = null;

async function initRedis() {
  try {
    redisClient = createClient({
      url: REDIS_URL
    });

    redisClient.on('error', (err) => console.error('Redis Client Error', err));
    redisClient.on('connect', () => console.log('✅ Redis connected'));
    redisClient.on('ready', () => console.log('✅ Redis ready'));

    await redisClient.connect();
    return true;
  } catch (error) {
    console.error('❌ Redis connection failed:', error);
    console.warn('⚠️ Continuing without Redis cache...');
    return false;
  }
}

// Cache helper functions
async function getCache(key) {
  if (!redisClient) return null;
  try {
    const cached = await redisClient.get(key);
    return cached ? JSON.parse(cached) : null;
  } catch (error) {
    console.error('Redis get error:', error);
    return null;
  }
}

async function setCache(key, value, ttlSeconds = 300) {
  if (!redisClient) return;
  try {
    await redisClient.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch (error) {
    console.error('Redis set error:', error);
  }
}

async function deleteCache(pattern) {
  if (!redisClient) return;
  try {
    const keys = await redisClient.keys(pattern);
    if (keys.length > 0) {
      await redisClient.del(keys);
    }
  } catch (error) {
    console.error('Redis delete error:', error);
  }
}

// Generate cache key from request
function generateCacheKey(endpoint, params, userId) {
  const paramsStr = JSON.stringify(params);
  return `gmail:${userId}:${endpoint}:${Buffer.from(paramsStr).toString('base64')}`;
}

// Proxy Gmail API request
async function proxyGmailRequest(method, endpoint, accessToken, params = {}, body = null) {
  const url = `https://gmail.googleapis.com/gmail/v1/${endpoint}`;
  
  const config = {
    method,
    url,
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    params: method === 'GET' ? params : undefined,
    data: body || undefined
  };

  try {
    const response = await axios(config);
    return { success: true, data: response.data, status: response.status };
  } catch (error) {
    return {
      success: false,
      error: error.response?.data || error.message,
      status: error.response?.status || 500
    };
  }
}

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    redis: redisClient ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});

// ==========================================
// USER PREFERENCES API
// ==========================================

// Get user preferences
app.get('/api/preferences/:userEmail', async (req, res) => {
  try {
    const { userEmail } = req.params;
    const accessToken = req.headers.authorization?.replace('Bearer ', '');

    if (!accessToken) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    const preferences = await getUserPreferences(userEmail);
    
    if (!preferences) {
      return res.status(404).json({ error: 'Preferences not found' });
    }

    res.json({
      success: true,
      preferences,
    });
  } catch (error) {
    console.error('Error getting preferences:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Save user preferences
app.post('/api/preferences/:userEmail', async (req, res) => {
  try {
    const { userEmail } = req.params;
    const accessToken = req.headers.authorization?.replace('Bearer ', '');
    const { preferences } = req.body;

    if (!accessToken) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    if (!preferences) {
      return res.status(400).json({ error: 'Preferences data required' });
    }

    const result = await saveUserPreferences(userEmail, preferences);

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Error saving preferences:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Update scheduled meetings
app.post('/api/preferences/:userEmail/scheduled-meetings', async (req, res) => {
  try {
    const { userEmail } = req.params;
    const accessToken = req.headers.authorization?.replace('Bearer ', '');
    const { emailIds } = req.body;

    if (!accessToken) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    const result = await updateScheduledMeetings(userEmail, emailIds);

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Error updating scheduled meetings:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Update priority keywords
app.post('/api/preferences/:userEmail/priority-keywords', async (req, res) => {
  try {
    const { userEmail } = req.params;
    const accessToken = req.headers.authorization?.replace('Bearer ', '');
    const { keywords } = req.body;

    if (!accessToken) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    const result = await updatePriorityKeywords(userEmail, keywords);

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Error updating priority keywords:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Get last updated timestamp (for conflict resolution)
app.get('/api/preferences/:userEmail/last-updated', async (req, res) => {
  try {
    const { userEmail } = req.params;
    const accessToken = req.headers.authorization?.replace('Bearer ', '');

    if (!accessToken) {
      return res.status(401).json({ error: 'Missing access token' });
    }

    const result = await getLastUpdated(userEmail);

    if (!result) {
      return res.status(404).json({ error: 'Preferences not found' });
    }

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Error getting last updated:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Get user profile
app.get('/api/gmail/users/:userId/profile', async (req, res) => {
  const { userId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  const cacheKey = generateCacheKey('profile', { userId }, userId);
  
  // Try cache first
  const cached = await getCache(cacheKey);
  if (cached) {
    console.log('✅ Cache hit: profile');
    return res.json(cached);
  }

  // Fetch from Gmail API
  const result = await proxyGmailRequest('GET', `users/${userId}/profile`, accessToken);
  
  if (result.success) {
    // Cache for 5 minutes (profile doesn't change often)
    await setCache(cacheKey, result.data, 300);
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// List messages
app.get('/api/gmail/users/:userId/messages', async (req, res) => {
  const { userId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');
  const { maxResults, pageToken, labelIds, q } = req.query;

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  const params = { maxResults, pageToken, labelIds, q };
  const cacheKey = generateCacheKey('messages', params, userId);
  
  // Try cache first
  const cached = await getCache(cacheKey);
  if (cached) {
    console.log('✅ Cache hit: messages list');
    return res.json(cached);
  }

  // Build query params
  const queryParams = {};
  if (maxResults) queryParams.maxResults = maxResults;
  if (pageToken) queryParams.pageToken = pageToken;
  if (labelIds) queryParams.labelIds = labelIds;
  if (q) queryParams.q = q;

  const queryString = new URLSearchParams(queryParams).toString();
  const endpoint = `users/${userId}/messages${queryString ? '?' + queryString : ''}`;
  
  const result = await proxyGmailRequest('GET', endpoint, accessToken);
  
  if (result.success) {
    // Cache for 1 minute (messages list changes frequently)
    await setCache(cacheKey, result.data, 60);
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Get message details
app.get('/api/gmail/users/:userId/messages/:messageId', async (req, res) => {
  const { userId, messageId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');
  const { format } = req.query;

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  const params = { messageId, format: format || 'full' };
  const cacheKey = generateCacheKey('message', params, userId);
  
  // Try cache first
  const cached = await getCache(cacheKey);
  if (cached) {
    console.log('✅ Cache hit: message', messageId);
    return res.json(cached);
  }

  // Fetch from Gmail API
  const queryParams = format ? `?format=${format}` : '';
  const endpoint = `users/${userId}/messages/${messageId}${queryParams}`;
  
  const result = await proxyGmailRequest('GET', endpoint, accessToken);
  
  if (result.success) {
    // Cache for 10 minutes (message content doesn't change)
    await setCache(cacheKey, result.data, 600);
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Get labels
app.get('/api/gmail/users/:userId/labels', async (req, res) => {
  const { userId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  const cacheKey = generateCacheKey('labels', {}, userId);
  
  // Try cache first
  const cached = await getCache(cacheKey);
  if (cached) {
    console.log('✅ Cache hit: labels');
    return res.json(cached);
  }

  // Fetch from Gmail API
  const result = await proxyGmailRequest('GET', `users/${userId}/labels`, accessToken);
  
  if (result.success) {
    // Cache for 5 minutes
    await setCache(cacheKey, result.data, 300);
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Get specific label
app.get('/api/gmail/users/:userId/labels/:labelId', async (req, res) => {
  const { userId, labelId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  const cacheKey = generateCacheKey('label', { labelId }, userId);
  
  // Try cache first
  const cached = await getCache(cacheKey);
  if (cached) {
    console.log('✅ Cache hit: label', labelId);
    return res.json(cached);
  }

  // Fetch from Gmail API
  const result = await proxyGmailRequest('GET', `users/${userId}/labels/${labelId}`, accessToken);
  
  if (result.success) {
    // Cache for 5 minutes
    await setCache(cacheKey, result.data, 300);
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Modify message (mark as read, star, etc.)
app.post('/api/gmail/users/:userId/messages/:messageId/modify', async (req, res) => {
  const { userId, messageId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');
  const body = req.body;

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  // Invalidate cache for this message
  const messageCacheKey = generateCacheKey('message', { messageId }, userId);
  await deleteCache(`gmail:${userId}:message:*${messageId}*`);
  await deleteCache(`gmail:${userId}:messages:*`); // Invalidate messages list cache

  // Forward to Gmail API
  const endpoint = `users/${userId}/messages/${messageId}/modify`;
  const result = await proxyGmailRequest('POST', endpoint, accessToken, {}, body);
  
  if (result.success) {
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Send email
app.post('/api/gmail/users/:userId/messages/send', async (req, res) => {
  const { userId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');
  const body = req.body;

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  // Invalidate sent messages cache
  await deleteCache(`gmail:${userId}:messages:*SENT*`);

  // Forward to Gmail API
  const endpoint = `users/${userId}/messages/send`;
  const result = await proxyGmailRequest('POST', endpoint, accessToken, {}, body);
  
  if (result.success) {
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Trash/Untrash message
app.post('/api/gmail/users/:userId/messages/:messageId/trash', async (req, res) => {
  const { userId, messageId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  // Invalidate cache
  await deleteCache(`gmail:${userId}:message:*${messageId}*`);
  await deleteCache(`gmail:${userId}:messages:*`);

  const endpoint = `users/${userId}/messages/${messageId}/trash`;
  const result = await proxyGmailRequest('POST', endpoint, accessToken);
  
  if (result.success) {
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

app.post('/api/gmail/users/:userId/messages/:messageId/untrash', async (req, res) => {
  const { userId, messageId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  // Invalidate cache
  await deleteCache(`gmail:${userId}:message:*${messageId}*`);
  await deleteCache(`gmail:${userId}:messages:*`);

  const endpoint = `users/${userId}/messages/${messageId}/untrash`;
  const result = await proxyGmailRequest('POST', endpoint, accessToken);
  
  if (result.success) {
    res.json(result.data);
  } else {
    res.status(result.status).json(result.error);
  }
});

// Delete message
app.delete('/api/gmail/users/:userId/messages/:messageId', async (req, res) => {
  const { userId, messageId } = req.params;
  const accessToken = req.headers.authorization?.replace('Bearer ', '');

  if (!accessToken) {
    return res.status(401).json({ error: 'Missing access token' });
  }

  // Invalidate cache
  await deleteCache(`gmail:${userId}:message:*${messageId}*`);
  await deleteCache(`gmail:${userId}:messages:*`);

  const endpoint = `users/${userId}/messages/${messageId}`;
  const result = await proxyGmailRequest('DELETE', endpoint, accessToken);
  
  if (result.success) {
    res.status(204).send();
  } else {
    res.status(result.status).json(result.error);
  }
});

// Clear cache for user (admin endpoint)
app.delete('/api/cache/user/:userId', async (req, res) => {
  const { userId } = req.params;
  await deleteCache(`gmail:${userId}:*`);
  res.json({ message: `Cache cleared for user ${userId}` });
});

// Start server
async function startServer() {
  await initRedis();
  
  // Initialize PostgreSQL on startup
  try {
    await initPostgreSQL();
  } catch (error) {
    console.warn('⚠️ PostgreSQL initialization failed, continuing without it');
  }
  
  app.listen(PORT, () => {
    console.log(`🚀 Gmail Proxy Service running on port ${PORT}`);
    console.log(`📡 Redis: ${redisClient ? 'Enabled' : 'Disabled'}`);
  });
}

startServer().catch(console.error);

