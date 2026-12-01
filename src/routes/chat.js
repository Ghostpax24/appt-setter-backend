import express from 'express';
import { ChatService } from '../services/chat.js';
import pino from 'pino';

const logger = pino();
export const chatRouter = express.Router();

/**
 * POST /api/chat
 * Process a user message and return AI response
 *
 * Request body:
 * {
 *   "message": "user input",
 *   "conversationHistory": [{role: "user", content: "..."}, ...],  // optional
 *   "context": {customPrompt: "...", ...}  // optional
 * }
 *
 * Response:
 * {
 *   "response": "AI response",
 *   "qualified": true/false,
 *   "leadData": {name, email, phone, budget, timeline, ...},
 *   "closerBrief": "formatted brief for agent",
 *   "messages": [full conversation history],
 *   "usage": {input_tokens, output_tokens}
 * }
 */
chatRouter.post('/', async (req, res, next) => {
  try {
    const { message, conversationHistory = [], context = {} } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Message is required and must be a string',
      });
    }

    // Process the message
    const result = await ChatService.processMessage(
      message,
      conversationHistory,
      context
    );

    // If qualified, generate closer's brief
    const closerBrief = result.leadData
      ? ChatService.generateCloserBrief(result.messages, result.leadData)
      : null;

    res.json({
      response: result.response,
      qualified: result.qualified,
      leadData: result.leadData,
      closerBrief,
      messages: result.messages,
      usage: result.usage,
      requestId: req.id,
    });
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
    requestId: req.id,
  });
});
