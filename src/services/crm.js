import pino from 'pino';

const logger = pino();

/**
 * CRM Provider Interface
 * Abstract base class for all CRM integrations
 */
export class CRMProvider {
  constructor(config) {
    this.config = config;
    this.type = 'base';
  }

  /**
   * Create or update a contact in the CRM
   * @param {Object} contact - Contact data (name, email, phone, etc.)
   * @returns {Promise<Object>} - CRM contact object with ID
   */
  async upsertContact(contact) {
    throw new Error('upsertContact must be implemented by subclass');
  }

  /**
   * Create a deal/opportunity in the CRM
   * @param {Object} deal - Deal data (title, amount, stage, etc.)
   * @returns {Promise<Object>} - CRM deal object with ID
   */
  async createDeal(deal) {
    throw new Error('createDeal must be implemented by subclass');
  }

  /**
   * Associate a contact with a deal
   * @param {string} contactId - CRM contact ID
   * @param {string} dealId - CRM deal ID
   * @returns {Promise<boolean>} - Success
   */
  async associateContactToDeal(contactId, dealId) {
    throw new Error('associateContactToDeal must be implemented by subclass');
  }

  /**
   * Log a note/activity in the CRM
   * @param {string} contactId - CRM contact ID
   * @param {string} note - Activity note
   * @returns {Promise<boolean>} - Success
   */
  async logActivity(contactId, note) {
    throw new Error('logActivity must be implemented by subclass');
  }

  /**
   * Verify API credentials
   * @returns {Promise<boolean>} - Valid credentials
   */
  async verify() {
    throw new Error('verify must be implemented by subclass');
  }
}

/**
 * HubSpot CRM Provider
 * Handles all HubSpot API interactions
 */
export class HubSpotProvider extends CRMProvider {
  constructor(config) {
    super(config);
    this.type = 'hubspot';
    this.baseUrl = 'https://api.hubapi.com';
    this.apiKey = config.apiKey;
    this.portalId = config.portalId;
  }

  /**
   * Make an authenticated request to HubSpot API
   */
  async _request(method, endpoint, data = null) {
    const url = `${this.baseUrl}${endpoint}`;
    
    const options = {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
    };

    if (data) {
      options.body = JSON.stringify(data);
    }

    try {
      const response = await fetch(url, options);
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(`HubSpot API error: ${response.status} - ${JSON.stringify(errorData)}`);
      }

      return await response.json();
    } catch (error) {
      logger.error({
        type: 'hubspot_api_error',
        endpoint,
        method,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Upsert a contact in HubSpot
   * If email exists, update; otherwise create
   */
  async upsertContact(contact) {
    const { email, firstName, lastName, phone, properties = {} } = contact;

    if (!email) {
      throw new Error('Email is required for HubSpot contact');
    }

    const propertyMap = {
      firstname: firstName || '',
      lastname: lastName || '',
      phone: phone || '',
      ...properties,
    };

    const data = {
      properties: Object.entries(propertyMap).map(([key, value]) => ({
        objectProperty: key,
        value: String(value || ''),
      })),
    };

    try {
      // Try to upsert by email
      const result = await this._request(
        'POST',
        `/crm/v3/objects/contacts/batch/upsert`,
        {
          inputs: [
            {
              idProperty: 'email',
              id: email,
              properties: propertyMap,
            },
          ],
        }
      );

      logger.info({
        type: 'hubspot_contact_upserted',
        email,
        contactId: result.results?.[0]?.id,
      });

      return {
        id: result.results?.[0]?.id,
        email,
        ...propertyMap,
      };
    } catch (error) {
      logger.error({
        type: 'hubspot_upsert_failed',
        email,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Create a deal in HubSpot
   */
  async createDeal(deal) {
    const { title, amount, stage = 'negotiation', properties = {} } = deal;

    if (!title) {
      throw new Error('Deal title is required');
    }

    const propertyMap = {
      dealname: title,
      amount: amount || 0,
      dealstage: stage,
      ...properties,
    };

    try {
      const result = await this._request(
        'POST',
        `/crm/v3/objects/deals`,
        {
          properties: propertyMap,
        }
      );

      logger.info({
        type: 'hubspot_deal_created',
        title,
        dealId: result.id,
      });

      return {
        id: result.id,
        ...propertyMap,
      };
    } catch (error) {
      logger.error({
        type: 'hubspot_deal_create_failed',
        title,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Associate a contact with a deal
   */
  async associateContactToDeal(contactId, dealId) {
    if (!contactId || !dealId) {
      throw new Error('Both contactId and dealId are required');
    }

    try {
      await this._request(
        'PUT',
        `/crm/v3/objects/contacts/${contactId}/associations/deals/${dealId}`,
        {
          associationCategory: 'HUBSPOT_DEFINED',
          associationType: 'contact_to_deal',
        }
      );

      logger.info({
        type: 'hubspot_association_created',
        contactId,
        dealId,
      });

      return true;
    } catch (error) {
      logger.error({
        type: 'hubspot_association_failed',
        contactId,
        dealId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Log an activity/note in HubSpot
   */
  async logActivity(contactId, note) {
    if (!contactId || !note) {
      throw new Error('contactId and note are required');
    }

    try {
      const result = await this._request(
        'POST',
        `/crm/v3/objects/contacts/${contactId}/associations/notes`,
        {
          inputs: [
            {
              id: contactId,
              types: [
                {
                  associationCategory: 'HUBSPOT_DEFINED',
                  associationType: 'contact_to_note',
                },
              ],
            },
          ],
        }
      );

      logger.info({
        type: 'hubspot_activity_logged',
        contactId,
        note: note.substring(0, 100),
      });

      return true;
    } catch (error) {
      logger.error({
        type: 'hubspot_activity_failed',
        contactId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify HubSpot API credentials
   */
  async verify() {
    try {
      const result = await this._request('GET', '/crm/v3/objects/contacts?limit=1');
      logger.info({
        type: 'hubspot_verification_success',
        portalId: this.portalId,
      });
      return true;
    } catch (error) {
      logger.error({
        type: 'hubspot_verification_failed',
        error: error.message,
      });
      return false;
    }
  }
}

/**
 * Salesforce CRM Provider (Stubbed for future implementation)
 */
export class SalesforceProvider extends CRMProvider {
  constructor(config) {
    super(config);
    this.type = 'salesforce';
    // TODO: Implement Salesforce integration
  }

  async upsertContact(contact) {
    throw new Error('Salesforce integration coming soon');
  }

  async createDeal(deal) {
    throw new Error('Salesforce integration coming soon');
  }

  async verify() {
    throw new Error('Salesforce integration coming soon');
  }
}

/**
 * Pipedrive CRM Provider (Stubbed for future implementation)
 */
export class PipedriveProvider extends CRMProvider {
  constructor(config) {
    super(config);
    this.type = 'pipedrive';
    // TODO: Implement Pipedrive integration
  }

  async upsertContact(contact) {
    throw new Error('Pipedrive integration coming soon');
  }

  async createDeal(deal) {
    throw new Error('Pipedrive integration coming soon');
  }

  async verify() {
    throw new Error('Pipedrive integration coming soon');
  }
}

/**
 * Factory function to get the right CRM provider
 */
export function getCRMProvider(type, config) {
  switch (type?.toLowerCase()) {
    case 'hubspot':
      return new HubSpotProvider(config);
    case 'salesforce':
      return new SalesforceProvider(config);
    case 'pipedrive':
      return new PipedriveProvider(config);
    default:
      throw new Error(`Unknown CRM type: ${type}`);
  }
}
