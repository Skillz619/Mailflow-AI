# Gmail Proxy Service with Redis Caching

A server-side proxy service that caches Gmail API responses in Redis to reduce latency and API rate limiting.

## Features

- ✅ **Redis Caching**: Caches Gmail API responses with configurable TTLs
- ✅ **Automatic Cache Invalidation**: Clears cache when emails are modified
- ✅ **Fallback Support**: Frontend automatically falls back to direct Gmail API if proxy fails
- ✅ **Rate Limit Protection**: Reduces Gmail API calls by serving cached responses
- ✅ **Multi-User Support**: Cache keys are user-specific

## Architecture

```
Frontend → Gmail Proxy Service → Redis Cache
                ↓ (cache miss)
            Gmail API
```

## Cache Strategy

| Endpoint | TTL | Reason |
|----------|-----|--------|
| User Profile | 5 minutes | Changes infrequently |
| Messages List | 1 minute | Changes frequently |
| Message Details | 10 minutes | Content doesn't change |
| Labels | 5 minutes | Changes infrequently |

## Setup

### Local Development

1. **Install dependencies:**
   ```bash
   cd gmail-proxy-service
   npm install
   ```

2. **Start Redis:**
   ```bash
   # Using Docker
   docker run -d -p 6379:6379 redis:7-alpine
   
   # Or using Homebrew (macOS)
   brew install redis
   brew services start redis
   ```

3. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```

4. **Start the service:**
   ```bash
   npm start
   # Or for development with auto-reload
   npm run dev
   ```

### Docker Compose

The service is automatically included in `docker-compose.yml`:

```bash
docker-compose up -d
```

This will start:
- Redis (port 6379)
- Gmail Proxy Service (port 3001)
- AI Intelligence Service (port 8000)
- Frontend (port 5173)

## Configuration

### Environment Variables

- `PROXY_PORT`: Port for the proxy service (default: 3001)
- `REDIS_URL`: Redis connection URL (default: redis://localhost:6379)
- `FRONTEND_URL`: Frontend URL for CORS (default: http://localhost:5173)

### Frontend Configuration

Add to your `.env.local`:

```env
VITE_GMAIL_PROXY_URL=http://localhost:3001
```

Or set to empty string to disable proxy:

```env
VITE_GMAIL_PROXY_URL=
```

## API Endpoints

### Health Check
```
GET /health
```

### Gmail API Proxies

All endpoints require `Authorization: Bearer <access_token>` header.

- `GET /api/gmail/users/:userId/profile` - Get user profile
- `GET /api/gmail/users/:userId/messages` - List messages
- `GET /api/gmail/users/:userId/messages/:messageId` - Get message details
- `GET /api/gmail/users/:userId/labels` - List labels
- `GET /api/gmail/users/:userId/labels/:labelId` - Get label details
- `POST /api/gmail/users/:userId/messages/:messageId/modify` - Modify message
- `POST /api/gmail/users/:userId/messages/send` - Send email
- `POST /api/gmail/users/:userId/messages/:messageId/trash` - Trash message
- `POST /api/gmail/users/:userId/messages/:messageId/untrash` - Untrash message
- `DELETE /api/gmail/users/:userId/messages/:messageId` - Delete message

### Cache Management

- `DELETE /api/cache/user/:userId` - Clear all cache for a user

## How It Works

1. **Request Flow:**
   - Frontend makes request to proxy service
   - Proxy checks Redis cache
   - If cache hit: return cached response immediately
   - If cache miss: fetch from Gmail API, cache response, return to frontend

2. **Cache Invalidation:**
   - When emails are modified (read, star, trash, etc.), related cache entries are invalidated
   - Messages list cache is cleared when any message is modified

3. **Fallback:**
   - If proxy service is unavailable, frontend automatically falls back to direct Gmail API calls
   - No user-visible errors, seamless experience

## Performance Benefits

- **Reduced Latency**: Cached responses are served in <10ms vs 100-500ms for Gmail API
- **Fewer Rate Limits**: Shared cache reduces total Gmail API calls
- **Better UX**: Faster email loading, especially for frequently accessed emails

## Monitoring

Check service health:

```bash
curl http://localhost:3001/health
```

Response:
```json
{
  "status": "ok",
  "redis": "connected",
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

## Troubleshooting

### Redis Connection Failed

The service will continue to work without Redis, but caching will be disabled. Check:
- Redis is running: `redis-cli ping`
- Redis URL is correct in environment variables
- Network connectivity between services

### Cache Not Working

- Check Redis is connected: `GET /health`
- Verify cache keys: `redis-cli KEYS "gmail:*"`
- Check TTLs: `redis-cli TTL <key>`

### High Memory Usage

Redis may use significant memory with large caches. Consider:
- Reducing TTLs for less critical endpoints
- Implementing cache size limits
- Periodic cache cleanup

## License

Same as main project.

