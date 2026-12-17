export type WebhookDeliveryEventType = 'connection.created' | 'connection.deleted';
export type WebhookDeliveryState = 'pending_validation' | 'waiting' | 'sending';

/** What the event is about. The worker puts it on the log operation of each attempt. */
export interface WebhookDeliveryEventMetadata {
    connection: { id: number; name: string };
    /** Not set when the integration was deleted before the event. */
    integration?: { id: number; name: string; provider: string };
}

export interface DBWebhookDelivery {
    id: string;
    event_uuid: string;
    event_type: WebhookDeliveryEventType;
    account_id: number;
    environment_id: number;
    /** 'primary' or 'secondary' for the URLs of the environment, otherwise the URL itself. */
    target: string;
    payload: Record<string, unknown>;
    event_metadata: WebhookDeliveryEventMetadata | null;
    state: WebhookDeliveryState;
    attempts: number;
    last_status_code: number | null;
    next_attempt_at: Date;
    expires_at: Date;
    created_at: Date;
    updated_at: Date;
}
