/**
 * Conversational Bot State Machine - Client Agnostic
 * Drop-in replacement for static chat service
 * 
 * Usage for ANY client:
 * 1. Create ConversationConfig for your client
 * 2. Use ConversationalChatService.processMessage(message, state, config)
 * 3. Done — works for real estate, SaaS, fitness, whatever
 */

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

// ─── Conversation Config (Client-Specific) ────────────────────────

/**
 * Define a new client config like this:
 * 
 * const LAKESHORE_CONFIG = {
 *   name: 'Lakeshore Real Estate',
 *   fields: ['location', 'budget', 'timeline', 'name', 'phone'],
 *   scoring: {
 *     name: 25,
 *     phone: 25,
 *     location: 20,
 *     budget: 20,
 *     timeline: 10,
 *   },
 *   templates: {
 *     greeting: "Hi! 👋 I'm your AI assistant...",
 *     location: "Which region of Minnesota?",
 *     ...
 *   },
 *   nplPatterns: {
 *     location: [
 *       { pattern: 'brainerd', value: 'brainerd' },
 *       { pattern: 'minnetonka', value: 'twin-cities' },
 *     ],
 *     ...
 *   },
 *   hubspot: {
 *     fieldMap: { name: 'firstname', phone: 'phone', ... },
 *   },
 * };
 */

// ─── Default Lakeshore Config ──────────────────────────────────

export const LAKESHORE_CONFIG = {
  name: 'Lakeshore Real Estate',
  
  // Optional fields that can be skipped after one attempt
  optionalAfterOnceAsked: ['location', 'budget', 'timeline', 'name', 'phone', 'email'],
  
  fields: ['intent', 'location', 'budget', 'timeline', 'name', 'phone', 'email'],
  
  scoring: {
    intent: 10,
    name: 25,
    phone: 25,
    location: 20,
    budget: 20,
    timeline: 10,
    email: 10,
  },
  
  handoffThreshold: 80,
  
  templates: {
    greeting: "Hi! 👋 I'm your AI assistant. Let's find your perfect lake home in Minnesota. What are you looking for?",
    intent: "Are you looking to buy a lake home, sell one, or both?",
    location: "Which part of Minnesota are you drawn to — Brainerd Lakes, Twin Cities area, or somewhere else?",
    budget: "Perfect! What's your budget range?",
    timeline_buy: "When are you hoping to buy?",
    timeline_sell: "When are you hoping to sell?",
    timeline: "When are you hoping to close?",
    name: "Great! What's your name?",
    phone: "Best way to reach you?",
    email: "And an email so I can send you listings?",
    handoff: "Perfect, {name}! I've got everything I need. Devon will call you within 2 hours. Sound good?",
  },
  
  nplPatterns: {
    intent: [
      { regex: /sell|selling|list|listing|want to sell/i, value: 'sell' },
      { regex: /buy|buying|purchase|looking for|lake home/i, value: 'buy' },
      { regex: /both/i, value: 'both' },
    ],
    name: [
      { regex: /(?:my name is|i'm|im|call me|this is)\s+([A-Za-z\s]{2,})(?:\.|,|$)/i, 
        handler: (match) => match[1].trim().split(/\s+/)[0] },
      { regex: /^([A-Za-z]{3,})\s+([A-Za-z]{3,})$/, 
        handler: (match) => match[1] },
      { regex: /^([A-Za-z]{4,})$/i,
        handler: (match) => match[1] },
    ],
    location: [
      { regex: /brainerd|gull lake/i, value: 'brainerd' },
      { regex: /minnetonka|wayzata|twin cities/i, value: 'twin-cities' },
      { regex: /leech lake|walker/i, value: 'other' },
    ],
    budget: [
      { regex: /(\$?\d+)\s*([kK])?/, handler: (match) => {
        let amount = parseInt(match[1], 10);
        if (match[2]) amount *= 1000;
        return { min: Math.round(amount * 0.9), max: Math.round(amount * 1.1) };
      }},
    ],
    timeline: [
      { regex: /asap|urgent|soon|immediately|now/i, value: 'asap' },
      { regex: /30|within\s*30|30\s*days?/i, value: '30-days' },
      { regex: /60|within\s*60|60\s*days?/i, value: '60-days' },
      { regex: /90|3\s*month|within\s*90|90\s*days?/i, value: '90-days' },
      { regex: /6\s*month|within\s*6/i, value: '6-months' },
      { regex: /year|within\s*year/i, value: 'year+' },
    ],
    phone: [
      { regex: /(\+?1[-.\s]?)?(\(?\d{3}\)?[-.\s]?)?(\d{3}[-.\s]?)(\d{4})/, 
        handler: (match) => match[0].replace(/\D/g, '').slice(-10) },
    ],
    email: [
      { regex: /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/, 
        handler: (match) => match[1] },
    ],
  },
  
  hubspotFieldMap: {
    name: 'firstname',
    phone: 'phone',
    email: 'email',
    location: 'custom_location',
    budget: 'custom_budget',
    timeline: 'custom_timeline',
  },
  
  slackNotification: true,
};

// ─── Conversation State ────────────────────────────────────────

export function initState() {
  return {
    messageCount: 0,
    qualifyingScore: 0,
    conversationPhase: 'discovery', // discovery | qualification | handoff | closed
    startedAt: Date.now(),
    data: {},
  };
}

// ─── NLP Extraction ───────────────────────────────────────────

function extractEntities(message, config) {
  const entities = {};
  
  // Validate message
  if (!message || typeof message !== 'string') {
    return entities;
  }
  
  for (const [field, patterns] of Object.entries(config.nplPatterns)) {
    for (const pattern of patterns) {
      try {
        const match = message.match(pattern.regex);
        if (match) {
          if (pattern.handler) {
            entities[field] = pattern.handler(match);
          } else {
            entities[field] = pattern.value;
          }
          break;
        }
      } catch (e) {
        // Skip invalid patterns
        console.warn(`NLP pattern error for ${field}:`, e.message);
      }
    }
  }
  
  return entities;
}

// ─── Qualification Scoring ────────────────────────────────────

function scoreQualification(state, config) {
  let score = 0;
  for (const [field, points] of Object.entries(config.scoring)) {
    if (state.data[field]) score += points;
  }
  return Math.min(100, score);
}

// ─── Next Question Router ─────────────────────────────────────

function decideNextQuestion(state, config) {
  for (const field of config.fields) {
    // Skip fields that are already filled
    if (state.data[field] && state.data[field] !== 'exploring') {
      continue;
    }
    
    // If this is an optional field and we already asked it once without getting an answer, skip it
    if (config.optionalAfterOnceAsked && config.optionalAfterOnceAsked.includes(field)) {
      if (state.askedButNotAnswered && state.askedButNotAnswered[field]) {
        // We asked this before and user didn't provide a valid answer - skip it
        continue;
      }
    }
    
    // Return first missing field
    return field;
  }
  return 'handoff';
}

/**
 * Use Claude to understand entity extraction when regex fails
 * This provides intelligent fallback for complex user responses
 * @param {string} message - User message
 * @param {string} currentField - What field we're trying to extract
 * @param {Object} config - Client config
 * @returns {Promise<any>} - Extracted value or null if Claude can't understand
 */
async function extractWithClaude(message, currentField, config) {
  try {
    const prompt = `You are helping to extract information from a customer's message in a real estate chat.
    
Current question being asked: ${config.templates[currentField] || currentField}
User's message: "${message}"

Extract the value for "${currentField}" from the user's message. 

INSTRUCTIONS:
- For "intent": return "buy", "sell", or "both" (or null if not mentioned)
- For "location": return location name like "brainerd", "twin-cities", etc (or null)
- For "budget": return dollar amount as a number like 500000 (or null if no budget mentioned)
- For "timeline": return one of: "asap", "30-days", "60-days", "90-days", "6-months", "year+" (or null)
- For "name": return the person's first name (or null)
- For "phone": return 10-digit phone number (or null)
- For "email": return email address (or null)

If the user's message doesn't contain the requested information or is off-topic, return null.
Return ONLY the extracted value or null, nothing else.`;

    const response = await client.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 50,
      messages: [{ role: 'user', content: prompt }],
    });

    const result = response.content[0].type === 'text' ? response.content[0].text.trim() : null;
    
    if (result === 'null' || result === 'None' || result === '') {
      return null;
    }
    
    return result;
  } catch (error) {
    console.error('Claude extraction error:', error);
    return null;
  }
}

// ─── Response Generation ──────────────────────────────────────

function generateResponse(state, nextField, config) {
  // Handle conditional templates based on intent
  let templateKey = nextField;
  
  if (nextField === 'timeline' && state.data.intent) {
    // Use intent-specific timeline template
    templateKey = `timeline_${state.data.intent}`;
    // Fall back to generic timeline if specific one doesn't exist
    if (!config.templates[templateKey]) {
      templateKey = 'timeline';
    }
  }
  
  const template = config.templates[templateKey];
  if (!template) return "Tell me more!";
  
  // Simple template variable replacement
  return template.replace(/{(\w+)}/g, (match, key) => state.data[key] || '');
}

// ─── Main Service ─────────────────────────────────────────────

export class ConversationalChatService {
  /**
   * Process a message with conversational state machine
   * @param {string} message - User input
   * @param {Object} state - Current conversation state
   * @param {Object} config - Client config
   * @returns {Promise<Object>} - {response, updatedState, shouldSync}
   */
  static async processMessage(message, state, config) {
    // Initialize if needed
    if (!state) state = initState();
    
    // Increment message count
    state.messageCount += 1;
    
    // Extract entities from message (regex first)
    const entities = extractEntities(message, config);
    Object.assign(state.data, entities);
    
    // If regex didn't extract anything useful, use Claude for the CURRENT field being asked
    const currentField = decideNextQuestion(state, config);
    if (currentField !== 'handoff' && !entities[currentField]) {
      // No regex match for current field - try Claude
      const claudeResult = await extractWithClaude(message, currentField, config);
      if (claudeResult) {
        state.data[currentField] = claudeResult;
      } else if (config.optionalAfterOnceAsked && config.optionalAfterOnceAsked.includes(currentField)) {
        // Track how many times we've asked for this optional field without success
        if (!state.fieldAskedCount) state.fieldAskedCount = {};
        state.fieldAskedCount[currentField] = (state.fieldAskedCount[currentField] || 0) + 1;
        
        // After asking twice without an answer, mark it as asked and skip next time
        if (state.fieldAskedCount[currentField] >= 2) {
          if (!state.askedButNotAnswered) state.askedButNotAnswered = {};
          state.askedButNotAnswered[currentField] = true;
        }
      }
    }
    
    // Update score
    state.qualifyingScore = scoreQualification(state, config);
    
    // Decide what to ask next (after Claude might have filled something)
    const nextField = decideNextQuestion(state, config);
    
    // Generate response
    const response = generateResponse(state, nextField, config);
    
    // Check if should sync to HubSpot
    const shouldSync = this._shouldSyncToHubSpot(state, config);
    const hubspotPayload = shouldSync ? this.buildHubSpotPayload(state, config) : null;
    
    // Update phase
    if (nextField === 'handoff') {
      state.conversationPhase = 'handoff';
    } else if (state.qualifyingScore >= 50) {
      state.conversationPhase = 'qualification';
    }
    
    return {
      response,
      updatedState: state,
      shouldSync,
      hubspotPayload,
      nextField,
      qualifyingScore: state.qualifyingScore,
    };
  }
  
  /**
   * Check if we have enough data for HubSpot sync
   * @private
   */
  static _shouldSyncToHubSpot(state, config) {
    const hasName = state.data.name && state.data.name.length > 1;
    const hasContact = state.data.phone || state.data.email;
    const requiredFields = ['name', 'location', 'budget'];
    const hasRequired = requiredFields.every(f => state.data[f]);
    
    return hasName && hasContact && hasRequired;
  }
  
  /**
   * Build HubSpot contact payload from state
   * @param {Object} state - Conversation state
   * @param {Object} config - Client config
   * @returns {Object} - HubSpot-ready payload
   */
  static buildHubSpotPayload(state, config) {
    const payload = {};
    
    // Map state fields to HubSpot fields
    for (const [stateField, hubspotField] of Object.entries(config.hubspotFieldMap)) {
      if (state.data[stateField]) {
        payload[hubspotField] = state.data[stateField];
      }
    }
    
    // Add metadata
    payload.lifecyclestage = 'subscriber';
    payload.hs_lead_status = 'NEW';
    payload.source = `${config.name.toLowerCase().replace(/\s/g, '_')}_chat_widget`;
    
    return payload;
  }
  
  /**
   * Generate Slack notification for new qualified lead
   * @param {Object} state - Conversation state
   * @param {Object} config - Client config
   * @returns {Object} - Slack message payload
   */
  static generateSlackNotification(state, config) {
    return {
      text: `🔥 New Lead: ${state.data.name}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*New Lead for ${config.name}*\n\n*${state.data.name}*\n📱 ${state.data.phone}\n📧 ${state.data.email || 'pending'}\n\n🎯 ${state.data.location || 'TBD'} • $${state.data.budget?.max?.toLocaleString() || 'TBD'} • ${state.data.timeline || 'TBD'}`,
          },
        },
      ],
    };
  }
}
