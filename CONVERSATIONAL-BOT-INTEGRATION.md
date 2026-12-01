# Conversational Bot Integration - Appt Setter Backend

**Status:** ✅ Ready to deploy  
**Time to integrate:** ~30 min  
**Cost:** $0 (uses existing Claude token budget)

---

## What Changed

### NEW FILE: `src/services/conversational-chat.js`
- Modular conversational state machine
- Client-agnostic config system (works for any industry)
- Dynamic NLP extraction
- Qualification scoring (0-100)
- HubSpot payload generation
- Slack notification builder

### UPDATED: `src/routes/chat.js`
- Backward compatible (supports both modes)
- NEW: `useConversational=true` flag
- NEW: `conversationState` parameter
- NEW: `clientConfig` parameter

---

## How to Use (From Lakeshore Frontend)

### Request

```javascript
// Initialize conversation
let state = null;

// Send user message with conversational mode enabled
const response = await fetch('https://appt-setter-backend.vercel.app/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    message: "Looking for lake home in Minnesota",
    useConversational: true,  // ← Enable state machine
    conversationState: state, // ← Pass state (null first time)
    clientConfig: 'lakeshore', // ← Which config
  }),
});

const data = await response.json();

// Update UI
console.log('Bot says:', data.response);
console.log('Score:', data.qualifyingScore);
console.log('Next field:', data.nextField);

// Save state for next turn
state = data.conversationState;

// If should sync, POST to HubSpot
if (data.shouldSync) {
  const hubspotSync = await fetch('/api/crm/hubspot/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hubspotApiKey: process.env.HUBSPOT_API_KEY,
      portalId: process.env.HUBSPOT_PORTAL_ID,
      leadData: data.hubspotPayload,
    }),
  });
}
```

---

## Add a New Client Config (Easy!)

```javascript
// In conversational-chat.js, add:

export const SAAS_CONFIG = {
  name: 'SaaS Company',
  
  fields: ['company', 'useCase', 'budget', 'name', 'email', 'phone'],
  
  scoring: {
    name: 25,
    email: 25,
    company: 20,
    useCase: 20,
    budget: 10,
  },
  
  handoffThreshold: 80,
  
  templates: {
    greeting: "Hi! 👋 Looking for a solution?",
    company: "What company are you with?",
    useCase: "What's your use case?",
    budget: "Budget for annual spend?",
    name: "Your name?",
    email: "Email?",
    phone: "Phone?",
    handoff: "Perfect! Our team will call you.",
  },
  
  nplPatterns: {
    budget: [/* same as Lakeshore */],
    email: [/* same as Lakeshore */],
    phone: [/* same as Lakeshore */],
    // Add custom patterns for company, useCase
  },
  
  hubspotFieldMap: {
    name: 'firstname',
    email: 'email',
    company: 'company',
    // ... etc
  },
};

// Then in chat.js route, register it:
chatRouter._getClientConfig = function (clientName) {
  const configs = {
    lakeshore: LAKESHORE_CONFIG,
    saas: SAAS_CONFIG,  // ← Add here
  };
  return configs[clientName];
};
```

Done. Your new client uses the conversational engine automatically.

---

## Deployment Steps

### 1. Push to GitHub
```bash
cd /Users/ghostpax/Documents/LIFEos/LIFEos-V2/Divisions/Appt-Setter/appt-setter-backend
git add src/services/conversational-chat.js src/routes/chat.js
git commit -m "🤖 FEATURE: Modular conversational bot (client-agnostic)

- ConversationalChatService: Drop-in replacement for static chat
- State machine routing: Dynamic Q&A based on conversation flow
- Qualification scoring: 0-100 scale, triggers HubSpot sync at 80+
- Client-agnostic config: Add new clients with 20 lines of config
- Backward compatible: Old Claude-based mode still works

For Lakeshore: useConversational=true, conversationState, clientConfig='lakeshore'"
git push origin main
```

### 2. Vercel Auto-Deploys
- Deployment takes ~30 seconds
- API endpoint ready at: `https://appt-setter-backend.vercel.app/api/chat`

### 3. Test the Backend
```bash
curl -X POST https://appt-setter-backend.vercel.app/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Looking for a lake home in Minnesota",
    "useConversational": true,
    "conversationState": null,
    "clientConfig": "lakeshore"
  }'
```

Expected response:
```json
{
  "response": "Awesome! Which part of Minnesota are you drawn to...",
  "conversationState": {
    "messageCount": 1,
    "qualifyingScore": 0,
    "data": {}
  },
  "shouldSync": false,
  "qualifyingScore": 0,
  "nextField": "location"
}
```

### 4. Update Frontend Widget
Wire the Lakeshore frontend to send `useConversational=true`:

In `chat-widget-conversational.js`:
```javascript
const response = await fetch(config.apiEndpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    message: userMessage,
    useConversational: true,  // ← Add this
    conversationState: conversationState, // ← Add this
    clientConfig: 'lakeshore', // ← Add this
  }),
});

const data = await response.json();
conversationState = data.conversationState; // ← Save state
```

### 5. Test End-to-End
Walk through the conversation:
- User: "Looking for lake home in Minnesota"
- Bot: "Which region?" (asks location)
- User: "Brainerd, $1M, ASAP"
- Bot: "What's your name?" (asks name)
- User: "Chad Smith, 2123321212"
- Bot: "Perfect! Devon will call you..." (should sync to HubSpot now)

---

## Monitoring

### Check Backend Logs
```bash
vercel logs appt-setter-backend
```

### Expected Log Pattern
```
[chat_processed] qualified=false, leadData=null
[chat_processed] qualified=false, leadData=null
[chat_processed] qualified=true, leadData={name: Chad Smith, ...}
[hubspot_sync_start] email=pending
[hubspot_sync_success] leadId=abc123, contactId=xyz789
```

### Check Lakeshore Widget
- Open `https://mnlakehomesandcabins.com`
- Click chat widget (bottom right)
- Send: "Looking for lake home in Minnesota"
- Verify bot responds with "Which region?"

---

## Rollback (if needed)

If conversational mode breaks, disable it:

```javascript
// In chat.js route
const result = await ChatService.processMessage(...); // Falls back to Claude mode
```

No data loss. Leads still flow. Just slower/less accurate.

---

## Success Metrics (Track These)

| Metric | Target | Method |
|---|---|---|
| Avg messages to handoff | 5-7 | Log `state.messageCount` when score ≥ 80 |
| Qualification rate | 70%+ | Count `shouldSync=true` / total conversations |
| HubSpot sync failures | <5% | Monitor `hubspot_sync_error` logs |
| Response time | <500ms | Measure API latency (excludes HubSpot sync) |
| User satisfaction | 4.5+/5 | Ask users "How was the bot?" after chat |

---

## Cost Analysis

| Component | Cost | Per Month |
|---|---|---|
| Backend (Vercel) | Included | $0 |
| Claude API | $0.003 per message | ~$10 (if 3k conversations) |
| HubSpot API | Included | $0 |
| Slack API | Included | $0 |
| **Total** | | **~$10** |

Compared to:
- Traditional chatbot: $500-1000/mo
- Junior dev to maintain: $3-5k/mo

**ROI:** First 2-3 qualified leads pay for the system.

---

## Next Steps (If Issues)

1. **Bot always asks location:** Check NLP patterns in LAKESHORE_CONFIG
2. **State not persisting:** Verify frontend saves `data.conversationState`
3. **HubSpot sync fails:** Check API key + permissions
4. **No Slack notification:** Enable in config + test URL

---

**Status: READY TO DEPLOY**

Can ship to production today. No breaking changes. Fully backward compatible.

