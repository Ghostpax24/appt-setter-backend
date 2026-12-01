# Deployment Guide — Appt Setter Backend

## Vercel Deployment (Recommended)

### Prerequisites
- Vercel account (free tier OK)
- Node 18+
- Anthropic API key

### Step 1: Deploy to Vercel

```bash
# Install Vercel CLI globally
npm install -g vercel

# Navigate to backend directory
cd Divisions/Appt-Setter/appt-setter-backend

# Deploy
vercel deploy --prod
```

This outputs a URL like: `https://appt-setter-backend.vercel.app`

### Step 2: Set Environment Variables

```bash
vercel env add ANTHROPIC_API_KEY sk-ant-...
vercel env add NODE_ENV production
vercel env add LOG_LEVEL info
vercel env add CORS_ORIGINS "https://mnlakehomesandcabins.com,https://appt-setter.vercel.app"
```

Redeploy to apply:
```bash
vercel deploy --prod
```

### Step 3: Verify Deployment

```bash
curl https://appt-setter-backend.vercel.app/api/health
```

Should return:
```json
{"status":"ok","service":"appt-setter-backend","timestamp":"...","uptime":...}
```

---

## Local Development Setup

### Installation
```bash
# Clone/navigate to repo
cd Divisions/Appt-Setter/appt-setter-backend

# Install dependencies
npm install

# Create .env
cp .env.example .env

# Edit .env with your keys
# ANTHROPIC_API_KEY=sk-ant-...
```

### Running Locally
```bash
# Development (with auto-reload)
npm run dev

# Or production mode
npm start
```

Access at `http://localhost:3000`

---

## Integration with Lakeshore RE Frontend

### Update Widget URL

The chat widget on `mnlakehomesandcabins.com` currently points to:
```
https://appt-setter.vercel.app/api/chat
```

If using the new backend, update to:
```
https://appt-setter-backend.vercel.app/api/chat
```

**File to update:**
```
Divisions/Lakeshore-Real-Estate/airo-website-source/public/appt-setter-widget-embed.js

// Find this line:
apiEndpoint: 'https://appt-setter.vercel.app/api/chat',

// Change to:
apiEndpoint: 'https://appt-setter-backend.vercel.app/api/chat',
```

Then redeploy the Lakeshore RE site.

---

## End-to-End Test

### 1. Send a Chat Message
```bash
curl -X POST https://appt-setter-backend.vercel.app/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Hi! I want to buy a waterfront home on Leech Lake, budget $500k"
  }'
```

### 2. When Qualified, Sync to HubSpot
```bash
curl -X POST https://appt-setter-backend.vercel.app/api/crm/hubspot/sync \
  -H "Content-Type: application/json" \
  -d '{
    "hubspotApiKey": "pat-na2-...",
    "portalId": "248201208",
    "leadData": {
      "name": "John Smith",
      "email": "john@example.com",
      "phone": "612-555-0123",
      "budget": "$450k-$500k",
      "timeline": "Next 3 months",
      "location": "Leech Lake",
      "dealType": "buyer",
      "confidence": 0.85
    }
  }'
```

### 3. Verify in HubSpot
Check `https://app.hubspot.com/contacts/248201208/lists/all` — the contact should appear with the deal linked.

---

## Troubleshooting

### "Invalid HubSpot API credentials"
- Verify the `apiKey` starts with `pat-na2-`
- Confirm the `portalId` matches your HubSpot account
- Test with: `GET /api/crm/hubspot/health?apiKey=...&portalId=...`

### "ANTHROPIC_API_KEY not found"
- Ensure the env var is set in Vercel: `vercel env list`
- Redeploy after adding: `vercel deploy --prod`

### CORS errors
- Verify the requesting domain is in `CORS_ORIGINS`
- Add domains: `vercel env add CORS_ORIGINS "https://yourdomain.com"`

### Chat returns "Last message must be from user"
- The `conversationHistory` array must have alternating user/assistant messages
- Last message in history must be from "user", not "assistant"

---

## Monitoring

### Logs
View real-time logs:
```bash
vercel logs appt-setter-backend --follow
```

### Performance
Monitor in Vercel Dashboard:
```
https://vercel.com/dashboard → Your Project → Analytics
```

Each function invocation shows:
- Execution time
- Memory usage
- Status code

---

## Scaling Strategy (Future)

### Phase 1 (Current) — Single Vercel Deployment
- One backend serves all customers
- HubSpot/CRM credentials passed at request time
- Good for: <1000 leads/month

### Phase 2 — Database Persistence
Add PostgreSQL to store leads:
```bash
vercel env add DATABASE_URL postgresql://...
```

Replace in-memory `leadStore` with database queries.

### Phase 3 — Async Job Queue
Add Redis for background HubSpot sync:
```bash
vercel env add REDIS_URL redis://...
```

Decouple chat from CRM sync for faster responses.

### Phase 4 — Multi-Workspace
Isolate customer data per workspace (like Stripe, HubSpot, etc.):
- Each customer has their own API key
- Encryption for sensitive data
- Role-based access control

---

## Support & Rollback

### Quick Rollback
```bash
# View deployments
vercel deployments list

# Revert to previous version
vercel promote <deployment-url>
```

### Zero-Downtime Deploy
Vercel handles this automatically — new version deploys in parallel, switches traffic once verified.

---

**Status:** ✅ Ready for Production  
**Last Updated:** 2026-12-02
