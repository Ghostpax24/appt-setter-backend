# Database Schema — Appt Setter

Production schema for PostgreSQL. Enables multi-tenant lead tracking, conversation history, and CRM mapping.

```sql
-- === WORKSPACES (Multi-tenancy) ===
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- === CUSTOMERS ===
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  subscription_tier VARCHAR(50), -- starter, pro, enterprise
  crm_type VARCHAR(50), -- hubspot, salesforce, pipedrive, custom
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, email)
);

-- === CRM CREDENTIALS (Encrypted at rest) ===
CREATE TABLE crm_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  crm_type VARCHAR(50) NOT NULL,
  api_key_encrypted TEXT NOT NULL, -- Encrypted with KMS
  api_key_last_4 VARCHAR(10), -- For display
  config_json JSONB, -- Additional config (portal_id, etc.)
  verified_at TIMESTAMPTZ,
  failed_verification_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- === LEADS ===
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  
  -- Lead data
  name VARCHAR(255),
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  location VARCHAR(255),
  budget VARCHAR(100),
  timeline VARCHAR(255),
  deal_type VARCHAR(50), -- buyer, seller, valuation, lease
  
  -- AI qualification
  qualified BOOLEAN,
  confidence FLOAT,
  motivation TEXT,
  objections JSONB, -- JSON array of objection strings
  
  -- CRM mapping
  crm_type VARCHAR(50),
  crm_contact_id VARCHAR(255),
  crm_deal_id VARCHAR(255),
  crm_synced_at TIMESTAMPTZ,
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(customer_id, email)
);

CREATE INDEX idx_leads_customer ON leads(customer_id);
CREATE INDEX idx_leads_qualified ON leads(qualified);
CREATE INDEX idx_leads_created ON leads(created_at DESC);

-- === CONVERSATIONS ===
CREATE TABLE conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  
  -- Message history (stored as JSONB for flexibility)
  messages JSONB NOT NULL, -- [{role, content, timestamp}, ...]
  
  -- Metadata
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_seconds INT,
  token_usage JSONB, -- {input_tokens, output_tokens}
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_conversations_lead ON conversations(lead_id);
CREATE INDEX idx_conversations_customer ON conversations(customer_id);

-- === CRM SYNC LOG ===
-- Track all CRM sync attempts for debugging
CREATE TABLE crm_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  
  crm_type VARCHAR(50),
  action VARCHAR(100), -- upsert_contact, create_deal, associate, etc.
  status VARCHAR(50), -- success, failed, retry
  error_message TEXT,
  
  response_data JSONB, -- CRM response
  
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_crm_sync_logs_lead ON crm_sync_logs(lead_id);
CREATE INDEX idx_crm_sync_logs_customer ON crm_sync_logs(customer_id);
CREATE INDEX idx_crm_sync_logs_status ON crm_sync_logs(status);

-- === TEMPLATES (Optional: Pre-built qualification scripts) ===
CREATE TABLE templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  
  name VARCHAR(255) NOT NULL,
  industry VARCHAR(100),
  system_prompt TEXT,
  sample_questions JSONB, -- JSON array of example questions
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- === ANALYTICS ===
-- Daily aggregated metrics
CREATE TABLE daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  
  date DATE NOT NULL,
  
  messages_sent INT DEFAULT 0,
  leads_qualified INT DEFAULT 0,
  leads_created INT DEFAULT 0,
  crm_syncs INT DEFAULT 0,
  crm_sync_failures INT DEFAULT 0,
  avg_qualification_confidence FLOAT,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(customer_id, date)
);

CREATE INDEX idx_daily_metrics_customer ON daily_metrics(customer_id);
```

---

## Implementation in Node.js

### Environment Variables
```
DATABASE_URL=postgresql://user:password@host:5432/appt_setter
KMS_KEY_ID=aws-kms-key-id  # For encrypting API keys
```

### Connection Pool
```javascript
// src/db/connection.js
import pg from 'pg';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error({ type: 'db_pool_error', error: err });
});
```

### Storing Leads
```javascript
// src/db/leads.js
export async function createLead(customerId, workspaceId, leadData) {
  const query = `
    INSERT INTO leads (
      customer_id, workspace_id, name, email, phone,
      location, budget, timeline, deal_type,
      qualified, confidence, motivation, objections
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (customer_id, email) DO UPDATE SET
      updated_at = NOW(),
      qualified = COALESCE($10, leads.qualified),
      confidence = COALESCE($11, leads.confidence)
    RETURNING *;
  `;
  
  const result = await pool.query(query, [
    customerId,
    workspaceId,
    leadData.name,
    leadData.email,
    leadData.phone,
    leadData.location,
    leadData.budget,
    leadData.timeline,
    leadData.dealType,
    leadData.qualified,
    leadData.confidence,
    leadData.motivation,
    JSON.stringify(leadData.objections),
  ]);
  
  return result.rows[0];
}
```

### Retrieving Leads
```javascript
export async function getLeads(customerId, filters = {}) {
  let query = 'SELECT * FROM leads WHERE customer_id = $1';
  const params = [customerId];
  
  if (filters.qualified !== undefined) {
    query += ` AND qualified = $${params.length + 1}`;
    params.push(filters.qualified);
  }
  
  if (filters.since) {
    query += ` AND created_at >= $${params.length + 1}`;
    params.push(filters.since);
  }
  
  query += ' ORDER BY created_at DESC LIMIT 100';
  
  const result = await pool.query(query, params);
  return result.rows;
}
```

---

## Security Considerations

### API Keys Encryption
```javascript
// src/db/encryption.js
import crypto from 'crypto';

const kmsKeyId = process.env.KMS_KEY_ID;

export async function encryptApiKey(plaintext) {
  // Use AWS KMS or similar
  // This is a simplified example
  const cipher = crypto.createCipher('aes-256-cbc', process.env.ENCRYPTION_KEY);
  let encrypted = cipher.update(plaintext);
  encrypted += cipher.final('hex');
  return encrypted;
}

export async function decryptApiKey(encrypted) {
  const decipher = crypto.createDecipher('aes-256-cbc', process.env.ENCRYPTION_KEY);
  let decrypted = decipher.update(encrypted, 'hex');
  decrypted += decipher.final('utf8');
  return decrypted;
}
```

### Row-Level Security (Future)
PostgreSQL RLS policies ensure customers can only see their own data:
```sql
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY customer_leads_policy ON leads
  USING (customer_id = current_user_id())
  WITH CHECK (customer_id = current_user_id());
```

---

## Migration Strategy

### From In-Memory to Database
```javascript
// src/migration/migrate-leads.js
export async function migrateLead(leadData, customerId, workspaceId) {
  const existing = await getLeadByEmail(customerId, leadData.email);
  
  if (existing) {
    // Update existing
    await updateLead(existing.id, leadData);
  } else {
    // Create new
    await createLead(customerId, workspaceId, leadData);
  }
}
```

---

**Status:** ✅ Ready for Implementation  
**Last Updated:** 2026-12-02
