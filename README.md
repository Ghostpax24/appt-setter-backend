# Appt Setter Backend API

Production-ready AI lead qualification and CRM integration platform. Scales to multi-tenant SaaS with support for HubSpot, Salesforce, Pipedrive, and custom CRM integrations.

---

## 🚀 Quick Start

### Local Development

```bash
# Install dependencies
npm install

# Create .env file
cp .env.example .env
# Edit .env with your ANTHROPIC_API_KEY

# Start development server
npm run dev
```

Server runs on `http://localhost:3000`.

### Production Deployment (Vercel)

```bash
# Deploy to Vercel
vercel deploy

# Set environment variable
vercel env add ANTHROPIC_API_KEY sk-ant-...
```

---

## 📡 API Endpoints

### Chat Qualification

#### `POST /api/chat`

Process a user message and qualify the lead using Claude AI.

**Request:**
```json
{
  "message": "Hi! I'm looking for a waterfront cabin on Leech Lake, ideally 3+ bedrooms with a dock. Budget around $450k-500k.",
  "conversationHistory": [
    {"role": "user", "content": "..."},
    {"role": "assistant", "content": "..."}
  ],
  "context": {
    "customPrompt": "You are a real estate agent specializing in Minnesota lakefront properties."
  }
}
```

**Response:**
```json
{
  "response": "That sounds wonderful! Leech Lake has some beautiful properties. What's your timeline for making a purchase? And are you looking for year-round use or seasonal?",
  "qualified": false,
  "leadData": null,
  "closerBrief": null,
  "messages": [
    {"role": "user", "content": "..."},
    {"role": "assistant", "content": "..."}
  ],
  "usage": {
    "input_tokens": 256,
    "output_tokens": 48
  },
  "requestId": "req-uuid"
}
```

**When qualified:**
```json
{
  "response": "Perfect! I'll get you connected with Devon for a strategy call...",
  "qualified": true,
  "leadData": {
    "name": "John Smith",
    "email": "john@example.com",
    "phone": "612-555-0123",
    "location": "Leech Lake",
    "budget": "$450k-$500k",
    "timeline": "Next 3 months",
    "motivation": "Looking for a primary residence with waterfront access",
    "objections": [],
    "dealType": "buyer",
    "nextStep": "Schedule consultation",
    "confidence": 0.85
  },
  "closerBrief": "📋 CLOSER'S BRIEF\n\n👤 Prospect: John Smith\n📧 Email: john@example.com\n...",
  "messages": [...],
  "requestId": "req-uuid"
}
```

---

### HubSpot CRM Sync

#### `POST /api/crm/hubspot/sync`

Sync a qualified lead to HubSpot as a contact + deal.

**Request:**
```json
{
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
    "motivation": "Looking for a primary residence",
    "objections": [],
    "confidence": 0.85
  },
  "conversationHistory": [
    {"role": "user", "content": "..."},
    {"role": "assistant", "content": "..."}
  ]
}
```

**Response:**
```json
{
  "success": true,
  "leadId": "uuid-1234",
  "contactId": "601",
  "dealId": "1001",
  "status": "synced",
  "hubspotPortalUrl": "https://app.hubspot.com/contacts/248201208/contact/601",
  "requestId": "req-uuid"
}
```

**What it does:**
1. ✅ Verifies HubSpot API credentials
2. ✅ Creates or updates a contact in HubSpot
3. ✅ Creates a deal with the lead's budget and timeline
4. ✅ Associates the contact to the deal
5. ✅ Logs the full conversation history as an activity
6. ✅ Stores lead locally for tracking

---

#### `GET /api/crm/hubspot/status/:leadId`

Get the status of a synced lead.

**Response:**
```json
{
  "leadId": "uuid-1234",
  "status": "synced",
  "contactId": "601",
  "dealId": "1001",
  "createdAt": "2026-12-02T12:34:56.000Z",
  "email": "john@example.com"
}
```

---

#### `GET /api/crm/hubspot/health?apiKey=pat-na2-...&portalId=248201208`

Verify HubSpot API connection.

**Response:**
```json
{
  "status": "ok",
  "hubspot_api_valid": true,
  "requestId": "req-uuid"
}
```

---

### Health Checks

#### `GET /api/health`

Basic service health check.

**Response:**
```json
{
  "status": "ok",
  "service": "appt-setter-backend",
  "timestamp": "2026-12-02T12:34:56.000Z",
  "uptime": 1234.56,
  "requestId": "req-uuid"
}
```

---

## 🏗️ Architecture

### Chat Flow
```
User Message
    ↓
Claude AI (Qualification)
    ↓
Extract Lead Data (JSON parsing)
    ↓
Return Response + Qualified Flag
```

### CRM Sync Flow
```
Qualified Lead
    ↓
Verify HubSpot Credentials
    ↓
Upsert Contact
    ↓
Create Deal
    ↓
Associate Contact → Deal
    ↓
Log Conversation History
    ↓
Return Lead ID + Status
```

### Multi-CRM Architecture (Extensible)
```
CRMProvider (Base Class)
    ├── HubSpotProvider ✅
    ├── SalesforceProvider (TODO)
    ├── PipedriveProvider (TODO)
    └── Custom Provider Template
```

---

## 🔐 Security

- **API Keys:** Never stored; passed at request time per customer
- **CORS:** Whitelist configured origins only
- **Helmet:** Security headers enabled
- **Request IDs:** All logs traced with unique IDs
- **Error Handling:** No sensitive data in error responses

---

## 📊 Scaling Considerations

### Database (Future)
Replace in-memory `leadStore` with PostgreSQL:
```javascript
// src/db/leads.js
import { pool } from './connection.js';

export async function storeLead(leadData) {
  return pool.query(
    'INSERT INTO leads (id, hubspot_contact_id, hubspot_deal_id, email, data) VALUES ($1, $2, $3, $4, $5)',
    [leadData.id, leadData.contactId, leadData.dealId, leadData.email, JSON.stringify(leadData)]
  );
}
```

### Message Queue (Future)
For high-volume scenarios, add async job processing:
```javascript
// src/queue/hubspot-sync.js
import Bull from 'bull';

export const hubspotSyncQueue = new Bull('hubspot-sync', {
  redis: { url: process.env.REDIS_URL }
});

hubspotSyncQueue.process(async (job) => {
  const { leadData, hubspotConfig } = job.data;
  // Sync to HubSpot...
});
```

### Multi-Tenant (Future)
Add customer/workspace isolation:
```javascript
// Every request includes workspace context
req.workspace = {
  id: 'workspace-123',
  crmType: 'hubspot',
  crmConfig: { apiKey, portalId }
};
```

---

## 🧪 Testing

### Manual Testing

**Test lead qualification:**
```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Hi, I want to buy a lake home in Minnesota"
  }'
```

**Test HubSpot sync:**
```bash
curl -X POST http://localhost:3000/api/crm/hubspot/sync \
  -H "Content-Type: application/json" \
  -d '{
    "hubspotApiKey": "pat-na2-...",
    "portalId": "248201208",
    "leadData": {
      "name": "Test User",
      "email": "test@example.com",
      "budget": "$500k"
    }
  }'
```

**Check HubSpot connection:**
```bash
curl "http://localhost:3000/api/crm/hubspot/health?apiKey=pat-na2-...&portalId=248201208"
```

---

## 🔧 Configuration

### Environment Variables
- `ANTHROPIC_API_KEY` — Claude API key (required)
- `PORT` — Server port (default: 3000)
- `NODE_ENV` — Environment (development/production)
- `CORS_ORIGINS` — Comma-separated allowed domains
- `LOG_LEVEL` — Logging verbosity (info/debug/error)

### Runtime Configuration
HubSpot and other CRM credentials are passed per request (not stored), enabling true multi-tenant architecture:

```javascript
// Each request specifies its own CRM config
const crm = getCRMProvider('hubspot', {
  apiKey: req.body.hubspotApiKey,  // ← Customer's key
  portalId: req.body.portalId      // ← Customer's portal
});
```

---

## 📝 Adding New CRM Providers

1. **Extend the base class:**
   ```javascript
   // src/services/crm.js
   export class CustomCRMProvider extends CRMProvider {
     async upsertContact(contact) { ... }
     async createDeal(deal) { ... }
     async associateContactToDeal(contactId, dealId) { ... }
     async verify() { ... }
   }
   ```

2. **Register in factory:**
   ```javascript
   export function getCRMProvider(type, config) {
     switch (type?.toLowerCase()) {
       case 'customcrm':
         return new CustomCRMProvider(config);
       // ...
     }
   }
   ```

3. **Add route handler:**
   ```javascript
   // src/routes/crm.js
   crmRouter.post('/customcrm/sync', async (req, res) => {
     const crm = getCRMProvider('customcrm', config);
     // ... sync logic
   });
   ```

---

## 📞 Support

For issues or questions, reach out to Alfred or the development team.

---

**Status:** 🟢 Production-Ready  
**Last Updated:** 2026-12-02  
**Version:** 1.0.0
