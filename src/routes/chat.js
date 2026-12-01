import express from 'express';
import { ChatService } from '../services/chat.js';
import { ConversationalChatService, LAKESHORE_CONFIG, initState } from '../services/conversational-chat.js';
import pino from 'pino';

const logger = pino();
export const chatRouter = express.Router();

/**
 * POST /api/chat
 * Process a user message with optional conversational mode
 *
 * Request body:
 * {
 *   "message": "user input",
 *   "conversationHistory": [{role: "user", content: "..."}, ...],  // optional
 *   "context": {customPrompt: "...", ...},  // optional
 *   "useConversational": false,  // NEW: set to true for state machine routing
 *   "conversationState": {...},  // NEW: required if useConversational=true
 *   "clientConfig": "lakeshore"  // NEW: which client config to use
 * }
 *
 * Response:
 * {
 *   "response": "AI response",
 *   "qualified": true/false,
 *   "leadData": {...},
 *   "closerBrief": "formatted brief for agent",
 *   "messages": [...],
 *   "usage": {input_tokens, output_tokens}
 *   
 *   // NEW (conversational mode):
 *   "conversationState": {...},
 *   "shouldSync": false,
 *   "qualifyingScore": 85,
 *   "nextField": "phone"
 * }
 */
chatRouter.post('/', async (req, res, next) => {
  try {
    const {
      message,
      conversationHistory = [],
      context = {},
      useConversational = false,
      conversationState = null,
      clientConfig = 'lakeshore',
    } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Message is required and must be a string',
      });
    }

    // ─── MODE 1: Traditional Claude-based qualification ─────────
    if (!useConversational) {
      const result = await ChatService.processMessage(
        message,
        conversationHistory,
        context
      );

      const closerBrief = result.leadData
        ? ChatService.generateCloserBrief(result.messages, result.leadData)
        : null;

      return res.json({
        response: result.response,
        qualified: result.qualified,
        leadData: result.leadData,
        closerBrief,
        messages: result.messages,
        usage: result.usage,
        requestId: req.id,
      });
    }

    // ─── MODE 2: Conversational state machine (NEW) ────────────
    
    // Select config
    const config = this._getClientConfig(clientConfig);
    if (!config) {
      return res.status(400).json({
        error: `Unknown client config: ${clientConfig}`,
        availableConfigs: ['lakeshore'], // Add more as needed
      });
    }

    // Initialize state if first message
    const state = conversationState || initState();

    // Process with conversational service
    const result = await ConversationalChatService.processMessage(
      message,
      state,
      config
    );

    // Build response
    const response = {
      response: result.response,
      conversationState: result.updatedState,
      shouldSync: result.shouldSync,
      qualifyingScore: result.qualifyingScore,
      nextField: result.nextField,
      requestId: req.id,
    };

    // If should sync, prepare HubSpot payload
    if (result.shouldSync) {
      response.hubspotPayload = ConversationalChatService.buildHubSpotPayload(
        result.updatedState,
        config
      );
    }

    res.json(response);
  } catch (error) {
    logger.error({
      type: 'chat_route_error',
      error: error.message,
      requestId: req.id,
    });
    next(error);
  }
});

/**
 * GET /api/chat/health
 * Quick health check for the chat service
 */
chatRouter.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'chat',
    modes: ['traditional', 'conversational'],
    requestId: req.id,
  });
});

/**
 * Get client config by name
 * @private
 */
chatRouter._getClientConfig = function (clientName) {
  const configs = {
    lakeshore: LAKESHORE_CONFIG,
    // Add more clients here as needed
    // saas: SAAS_CONFIG,
    // fitness: FITNESS_CONFIG,
  };
  
  return configs[clientName];
};

export default chatRouter;
