import express from 'express';
import { getCRMProvider } from '../services/crm.js';
import pino from 'pino';
import { v4 as uuidv4 } from 'uuid';

const logger = pino();
export const crmRouter = express.Router();

// In-memory store for lead tracking (replace with database in production)
const leadStore = new Map();

/**
 * POST /api/crm/hubspot/sync
 * Sync a qualified lead to HubSpot
 *
 * Request body:
 * {
 *   "hubspotApiKey": "pat-na2-...",
 *   "portalId": "248201208",
 *   "leadData": {
 *     "name": "John Smith",
 *     "email": "john@example.com",
 *     "phone": "123-456-7890",
 *     "budget": "$450k-$500k",
 *     "timeline": "Next year",
 *     "location": "Minnetonka Lake",
 *     "dealType": "buyer",
 *     "motivation": "Upgrade from seasonal to primary residence",
 *     "objections": [],
 *     "confidence": 0.85
 *   },
 *   "conversationHistory": ["full chat history"]
 * }
 *
 * Response:
 * {
 *   "success": true,
 *   "leadId": "uuid",
 *   "contactId": "hubspot_contact_id",
 *   "dealId": "hubspot_deal_id",
 *   "status": "synced"
 * }
 */
crmRouter.post('/hubspot/sync', async (req, res, next) => {
  try {
    const {
      hubspotApiKey,
      portalId,
      leadData,
      conversationHistory = [],
    } = req.body;

    // Validate required fields
    if (!hubspotApiKey || !portalId) {
      return res.status(400).json({
        error: 'hubspotApiKey and portalId are required',
      });
    }

    if (!leadData || !leadData.email) {
      return res.status(400).json({
        error: 'leadData with email is required',
      });
    }

    // Create HubSpot provider instance
    const crm = getCRMProvider('hubspot', {
      apiKey: hubspotApiKey,
      portalId,
    });

    // Verify credentials
    const isValid = await crm.verify();
    if (!isValid) {
      return res.status(401).json({
        error: 'Invalid HubSpot API credentials',
      });
    }

    // 1. Upsert contact in HubSpot
    logger.info({
      type: 'hubspot_sync_start',
      email: leadData.email,
      name: leadData.name,
    });

    const contact = await crm.upsertContact({
      firstName: leadData.name?.split(' ')[0] || '',
      lastName: leadData.name?.split(' ').slice(1).join(' ') || '',
      email: leadData.email,
      phone: leadData.phone || '',
      properties: {
        budget: leadData.budget || '',
        timeline: leadData.timeline || '',
        location: leadData.location || '',
        motivation: leadData.motivation || '',
        deal_type: leadData.dealType || 'buyer',
        ai_qualification_confidence: (leadData.confidence * 100).toString(),
      },
    });

    // 2. Create a deal in HubSpot
    const dealTitle = `${leadData.dealType} - ${leadData.name} @ ${leadData.location}`;
    const deal = await crm.createDeal({
      title: dealTitle,
      amount: parseAmount(leadData.budget),
      stage: 'negotiation',
      properties: {
        pipeline: 'default',
        dealstage: 'negotiation',
        closedate: getTargetCloseDate(leadData.timeline),
      },
    });

    // 3. Associate contact to deal
    await crm.associateContactToDeal(contact.id, deal.id);

    // 4. Log the conversation history as an activity
    if (conversationHistory && conversationHistory.length > 0) {
      const conversationSummary = conversationHistory
        .map((msg) => `${msg.role.toUpperCase()}: ${msg.content}`)
        .join('\n')
        .substring(0, 5000); // HubSpot has note length limits

      await crm.logActivity(contact.id, `AI Qualification Conversation:\n\n${conversationSummary}`);
    }

    // Store lead locally for tracking
    const leadId = uuidv4();
    leadStore.set(leadId, {
      id: leadId,
      createdAt: new Date().toISOString(),
      hubspotContactId: contact.id,
      hubspotDealId: deal.id,
      leadData,
      conversationHistory,
      status: 'synced',
    });

    logger.info({
      type: 'hubspot_sync_success',
      leadId,
      contactId: contact.id,
      dealId: deal.id,
      email: leadData.email,
    });

    res.json({
      success: true,
      leadId,
      contactId: contact.id,
      dealId: deal.id,
      status: 'synced',
      hubspotPortalUrl: `https://app.hubspot.com/contacts/${portalId}/contact/${contact.id}`,
      requestId: req.id,
    });
  } catch (error) {
    logger.error({
      type: 'hubspot_sync_error',
      error: error.message,
      requestId: req.id,
    });
    next(error);
  }
});

/**
 * GET /api/crm/hubspot/status/:leadId
 * Get the status of a synced lead
 */
crmRouter.get('/hubspot/status/:leadId', (req, res) => {
  const { leadId } = req.params;
  const lead = leadStore.get(leadId);

  if (!lead) {
    return res.status(404).json({
      error: 'Lead not found',
    });
  }

  res.json({
    leadId,
    status: lead.status,
    contactId: lead.hubspotContactId,
    dealId: lead.hubspotDealId,
    createdAt: lead.createdAt,
    email: lead.leadData.email,
  });
});

/**
 * Parse budget string into numeric amount
 * Examples: "$450k-$500k" -> 475000, "$1M" -> 1000000
 * @private
 */
function parseAmount(budgetString) {
  if (!budgetString) return 0;

  const str = budgetString.toString().toUpperCase();
  const numbers = str.match(/[\d.]+/g);

  if (!numbers || numbers.length === 0) return 0;

  // If range, take average
  if (numbers.length > 1) {
    const avg = (parseFloat(numbers[0]) + parseFloat(numbers[1])) / 2;
    return str.includes('K') ? avg * 1000 : str.includes('M') ? avg * 1000000 : avg;
  }

  const num = parseFloat(numbers[0]);
  if (str.includes('K')) return num * 1000;
  if (str.includes('M')) return num * 1000000;
  return num;
}

/**
 * Calculate target close date from timeline string
 * @private
 */
function getTargetCloseDate(timelineString) {
  if (!timelineString) {
    return new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  }

  const str = timelineString.toLowerCase();
  const now = new Date();

  if (str.includes('immediate') || str.includes('asap')) {
    now.setDate(now.getDate() + 7);
  } else if (str.includes('week')) {
    now.setDate(now.getDate() + 7);
  } else if (str.includes('month')) {
    now.setMonth(now.getMonth() + 1);
  } else if (str.includes('year') || str.includes('next year')) {
    now.setFullYear(now.getFullYear() + 1);
  } else {
    now.setDate(now.getDate() + 90);
  }

  return now.toISOString().split('T')[0];
}

/**
 * GET /api/crm/hubspot/health
 * Verify HubSpot connection
 */
crmRouter.get('/hubspot/health', async (req, res, next) => {
  try {
    const { apiKey, portalId } = req.query;

    if (!apiKey || !portalId) {
      return res.status(400).json({
        error: 'apiKey and portalId query parameters required',
      });
    }

    const crm = getCRMProvider('hubspot', {
      apiKey,
      portalId,
    });

    const isValid = await crm.verify();

    res.json({
      status: isValid ? 'ok' : 'invalid',
      hubspot_api_valid: isValid,
      requestId: req.id,
    });
  } catch (error) {
    next(error);
  }
});
