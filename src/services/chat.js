import { Anthropic } from '@anthropic-ai/sdk';
import pino from 'pino';

const logger = pino();

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/**
 * Lead qualification system prompt
 * Adapt this per industry/client
 */
const QUALIFICATION_PROMPT = `You are an AI assistant for a real estate company helping to qualify leads.

Your job is to:
1. Have a natural conversation with the prospect
2. Gather key information: name, email, phone, location interest, budget, timeline, property type
3. Determine if they are a qualified lead (serious intent + viable budget + reasonable timeline)
4. When you have enough info, respond with a JSON block at the END of your message:

\`\`\`json
{
  "qualified": true/false,
  "confidence": 0.0-1.0,
  "name": "prospect name",
  "email": "prospect@email.com",
  "phone": "123-456-7890",
  "location": "lake region or city",
  "budget": "price range or amount",
  "timeline": "when they want to buy",
  "motivation": "why they want to buy",
  "objections": ["list", "of", "concerns"],
  "dealType": "buyer/seller/valuation/lease",
  "nextStep": "calendar invite / callback / follow-up"
}
\`\`\`

Do NOT include the JSON block until you have enough info. Keep the conversation natural and friendly.`;

/**
 * Chat service for lead qualification
 * Maintains conversation history and extracts structured lead data
 */
export class ChatService {
  /**
   * Process a user message and return AI response + qualification data
   * @param {string} userMessage - User input
   * @param {Array} conversationHistory - Previous messages (optional)
   * @param {Object} context - Custom context (industry, location, etc.)
   * @returns {Promise<Object>} - {response, qualified, leadData, messages}
   */
  static async processMessage(userMessage, conversationHistory = [], context = {}) {
    // Build messages array
    const messages = [
      ...conversationHistory,
      {
        role: 'user',
        content: userMessage,
      },
    ];

    try {
      const model = process.env.CLAUDE_MODEL || 'claude-3-5-sonnet-20241022';
      const response = await client.messages.create({
        model: model,
        max_tokens: 1024,
        system: QUALIFICATION_PROMPT + (context.customPrompt ? `\n\n${context.customPrompt}` : ''),
        messages,
      });

      const assistantMessage = response.content[0].text;

      // Parse the response for qualification data
      const { qualified, leadData } = this._extractLeadData(assistantMessage);

      logger.info({
        type: 'chat_processed',
        qualified,
        leadData: leadData ? { name: leadData.name, email: leadData.email } : null,
      });

      return {
        response: assistantMessage,
        qualified: qualified,
        leadData: leadData,
        messages: [
          ...messages,
          {
            role: 'assistant',
            content: assistantMessage,
          },
        ],
        usage: {
          input_tokens: response.usage.input_tokens,
          output_tokens: response.usage.output_tokens,
        },
      };
    } catch (error) {
      logger.error({
        type: 'chat_error',
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Extract structured lead data from Claude's response
   * Looks for JSON block at the end of the message
   * @private
   */
  static _extractLeadData(message) {
    // Look for JSON block at the end
    const jsonRegex = /```json\n([\s\S]*?)\n```/;
    const match = message.match(jsonRegex);

    if (match) {
      try {
        const leadData = JSON.parse(match[1]);
        return {
          qualified: leadData.qualified === true,
          leadData: {
            name: leadData.name,
            email: leadData.email,
            phone: leadData.phone,
            location: leadData.location,
            budget: leadData.budget,
            timeline: leadData.timeline,
            motivation: leadData.motivation,
            objections: leadData.objections,
            dealType: leadData.dealType,
            nextStep: leadData.nextStep,
            confidence: leadData.confidence || 0.5,
          },
        };
      } catch (error) {
        logger.error({
          type: 'json_parse_error',
          error: error.message,
        });
      }
    }

    return {
      qualified: false,
      leadData: null,
    };
  }

  /**
   * Get a brief summary of the conversation for the agent/closer
   * @param {Array} messages - Full conversation history
   * @param {Object} leadData - Extracted lead data
   * @returns {string} - Formatted brief for the agent
   */
  static generateCloserBrief(messages, leadData) {
    if (!leadData) {
      return 'No qualified lead data extracted.';
    }

    const brief = `
📋 CLOSER'S BRIEF

👤 Prospect: ${leadData.name}
📧 Email: ${leadData.email}
📱 Phone: ${leadData.phone}

🎯 Interest
  Location: ${leadData.location}
  Deal Type: ${leadData.dealType}
  Budget: ${leadData.budget}
  Timeline: ${leadData.timeline}

💡 Motivation
  ${leadData.motivation}

⚠️ Objections
  ${leadData.objections?.length > 0 ? leadData.objections.map(o => `• ${o}`).join('\n  ') : 'None noted'}

📞 Next Step
  ${leadData.nextStep}

Confidence: ${Math.round((leadData.confidence || 0.5) * 100)}%
    `.trim();

    return brief;
  }
}
