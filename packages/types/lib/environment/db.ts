import type { Timestamps, TimestampsAndDeletedCorrect } from '../db.js';

export interface DBEnvironmentVariable extends Timestamps {
    id: number;
    name: string;
    value: string;
    environment_id: number;
    value_iv: string | null;
    value_tag: string | null;
}

export interface DBEnvironment extends TimestampsAndDeletedCorrect {
    id: number;
    uuid: string;
    name: string;
    account_id: number;
    /**
     * @deprecated Field secret_key is deprecated.
     * New code should use SecretService to retrieve secrets for environments.
     * This field is populated for backward compatibility only.
     * It may be removed in a future release.
     */
    secret_key: string;
    public_key: string;
    callback_url: string | null;
    /**
     * @deprecated
     */
    webhook_url: string | null;
    /**
     * @deprecated
     */
    webhook_url_secondary: string | null;
    websockets_path: string | null;
    hmac_enabled: boolean;
    always_send_webhook: boolean;
    send_auth_webhook: boolean;
    hmac_key: string | null;
    hmac_digest?: string | null;

    secret_key_rotatable?: boolean;
    public_key_rotatable?: boolean;

    /**
     * @deprecated Field pending_secret_key is deprecated.
     * New code should use SecretService to rotate secrets for environments.
     * This field is populated for backward compatibility only.
     * It may be removed in a future release.
     */
    pending_secret_key: string | null;
    pending_public_key?: string | null;
    slack_notifications: boolean;

    webhook_receive_url: string | null;
    otlp_settings: { endpoint: string; headers: Record<string, string> } | null;
    is_production: boolean;
    /** When false, proxy requests cannot use a base URL override to reach a host other than the integration's own. */
    proxy_base_url_override_enabled: boolean;
}

/** A DBEnvironment with the secret columns omitted. Task-token requests never load them. */
export type EnvironmentWithoutSecrets = Omit<DBEnvironment, 'secret_key' | 'pending_secret_key' | 'hmac_key' | 'otlp_settings'>;

export interface DBExternalWebhook extends Timestamps {
    id: number;
    environment_id: number;
    primary_url: string | null;
    secondary_url: string | null;
    on_sync_completion_always: boolean;
    on_auth_creation: boolean;
    on_auth_refresh_error: boolean;
    on_sync_error: boolean;
    on_async_action_completion: boolean;
    on_connection_deletion: boolean;
}

export interface DBAPISecret extends Timestamps {
    id: number;
    environment_id: number;
    display_name: string;
    secret: string;
    iv: string;
    tag: string;
    hashed: string;
    is_default: boolean;
}

export type CustomerKeyType = 'api' | 'webhook_signing';

export interface DBCustomerKey extends Timestamps {
    id: number;
    uuid: string;
    account_id: number;
    key_type: CustomerKeyType;
    display_name: string;
    scopes: string[] | null;
    secret: string;
    iv: string;
    tag: string;
    hashed: string;
    sandbox_signing_secret: string | null;
    sandbox_signing_secret_iv: string | null;
    sandbox_signing_secret_tag: string | null;
    last_used_at: Date | null;
    expires_at: Date | null;
    /** IP addresses and CIDR ranges the API key can be used from. Empty means any address. */
    allowed_ips: string[];
    deleted_at: Date | null;
}

export type CustomerKeyEntityType = 'environment' | 'account';

export interface DBCustomerKeyRelation {
    customer_key_id: number;
    entity_type: CustomerKeyEntityType;
    entity_id: number;
}
