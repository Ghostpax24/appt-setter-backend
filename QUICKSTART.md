# Quick Start — Appt Setter Backend

## 🚀 60-Second Setup

```bash
# 1. Navigate to backend
cd Divisions/Appt-Setter/appt-setter-backend

# 2. Install
npm install

# 3. Create env
cp .env.example .env

# 4. Add your Anthropic key to .env
# ANTHROPIC_API_KEY=sk-ant-...

# 5. Run
npm run dev

# 6. Test
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Hi I want to buy a lake home in Minnesota"}'
```

---

## 🔗 Integration Checklist

- [ ] Backend deployed to Vercel (or your server)
- [ ] `ANTHROPIC_API_KEY` env var set
- [ ] Chat widget URL updated: `https://[your-backend]/api/chat`
- [ ] HubSpot API key ready: `pat-na2-...`
- [ ] Portal ID confirmed: `248201208` (or yours)
- [ ] Test lead qualification flow
- [ ] Test HubSpot sync
- [ ] Verify lead appears in HubSpot

---

## 📊 API Response Flow

### Message → Claude → Qualified → HubSpot

```
User sends message
    ↓
POST /api/chat
    ↓
Claude AI qualifies
    ↓
Extracts lead JSON
    ↓
Return { response, qualified, leadData }
    ↓
If qualified = true:
    ↓
    POST /api/crm/hubspot/sync
        ↓
    Create contact in HubSpot
    Create deal in HubSpot
    Link contact → deal
    Log conversation
        ↓
    Return { contactId, dealId, status: "synced" }
```

---

## 🧪 Test Commands

### Test Chat
```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Looking for a 3-bed waterfront home on Leech Lake, $450k-500k, need it by next summer"
  }'
```

### Test HubSpot Sync
```bash
curl -X POST http://localhost:3000/api/crm/hubspot/sync \
  -H "Content-Type: application/json" \
  -d '{
    "hubspotApiKey": "pat-na2-INSERT-YOUR-KEY-HERE",
    "portalId": "248201208",
    "leadData": {
      "name": "Test User",
      "email": "test@example.com",
      "phone": "612-555-0123",
      "budget": "$450k-$500k",
      "timeline": "Next summer",
      "location": "Leech Lake",
      "dealType": "buyer",
      "confidence": 0.9
    }
  }'
```

### Test HubSpot Connection
```bash
curl "http://localhost:3000/api/crm/hubspot/health?apiKey=pat-na2-...&portalId=248201208"
```

---

## 📁 Project Structure

```
appt-setter-backend/
├── src/
│   ├── server.js              # Express app + middleware
│   ├── services/
│   │   ├── chat.js           # Claude integration + lead extraction
│   │   └── crm.js            # CRM abstraction layer (HubSpot, Salesforce, etc.)
│   ├── routes/
│   │   ├── chat.js           # POST /api/chat
│   │   ├── crm.js            # POST /api/crm/hubspot/sync
│   │   └── health.js         # GET /api/health
│   └── middleware/
│       └── errorHandler.js   # Global error handling
├── package.json              # Dependencies
├── .env.example             # Environment template
├── vercel.json              # Vercel config
├── README.md                # Full API docs
├── DEPLOYMENT.md            # Deployment guide
└── DATABASE-SCHEMA.md       # PostgreSQL schema (future)
```

---

## 🔑 Key Features

✅ **Claude-powered lead qualification** — Understands intent, extracts structured data  
✅ **HubSpot integration** — Auto-creates contacts + deals  
✅ **Multi-CRM ready** — Extensible provider architecture (Salesforce, Pipedrive coming)  
✅ **Conversation memory** — Full chat history preserved  
✅ **Closer's brief** — Formatted summary for the sales team  
✅ **Request tracing** — Every request has a unique ID for debugging  
✅ **Error handling** — Consistent JSON error responses  
✅ **Vercel-ready** — One-click deployment  

---

## 🚨 Troubleshooting

**Q: "ANTHROPIC_API_KEY not found"**  
A: Set the env var: `export ANTHROPIC_API_KEY=sk-ant-...`

**Q: "Cannot qualify lead"**  
A: Check the conversation history is alternating user/assistant messages.

**Q: "HubSpot sync failed"**  
A: Verify API key and portal ID. Test with `/api/crm/hubspot/health`.

**Q: "CORS error when calling from widget"**  
A: Add your domain to `CORS_ORIGINS` in .env

---

## 📞 Next Steps

1. **Deploy:** Follow `DEPLOYMENT.md`
2. **Integrate:** Update widget URL in Lakeshore RE site
3. **Test:** Send a message through the chat widget
4. **Monitor:** Watch leads appear in HubSpot

---

**Ready?** Let's go. 🚀

For full details, see:
- `README.md` — API documentation
- `DEPLOYMENT.md` — Deployment steps
- `DATABASE-SCHEMA.md` — Future database setup
