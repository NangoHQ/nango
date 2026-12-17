export type WebhookDeliveryEventType = 'connection.created' | 'connection.deleted';
export type WebhookDeliveryState = 'pending_validation' | 'waiting' | 'sending';

export interface DBWebhookDelivery {
    id: string;
    event_uuid: string;
    event_type: WebhookDeliveryEventType;
    account_id: number;
    environment_id: number;
    /** 'primary' or 'secondary' for the URLs of the environment, otherwise the URL itself. */
    target: string;
    payload: Record<string, unknown>;
    state: WebhookDeliveryState;
    attempts: number;
    last_status_code: number | null;
    next_attempt_at: Date;
    expires_at: Date;
    created_at: Date;
    updated_at: Date;
}
