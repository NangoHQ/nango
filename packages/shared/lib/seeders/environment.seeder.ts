import { v4 as uuid } from 'uuid';

import db from '@nangohq/database';

import environmentService from '../services/environment.service.js';

import type { DBEnvironment } from '@nangohq/types';

export async function createEnvironmentSeed(accountId: number = 0, envName: string = uuid()): Promise<DBEnvironment> {
    return (await environmentService.createEnvironment(db.knex, { accountId: accountId, name: envName })).unwrap().environment;
}

export function getTestEnvironment(data?: Partial<DBEnvironment>): DBEnvironment {
    return {
        id: 1,
        account_id: 1,
        always_send_webhook: false,
        callback_url: null,
        created_at: new Date(),
        updated_at: new Date(),
        hmac_enabled: false,
        hmac_digest: null,
        hmac_key: null,
        name: 'test',
        otlp_settings: null,
        is_production: false,
        proxy_base_url_override_enabled: true,
        pending_public_key: null,
        pending_secret_key: null,
        public_key: '',
        public_key_rotatable: false,
        secret_key: '',
        secret_key_rotatable: false,
        send_auth_webhook: false,
        slack_notifications: false,
        uuid: 'ad49e079-ba61-44ae-b0cf-823662523527',
        webhook_receive_url: null,
        websockets_path: null,
        webhook_url: null,
        webhook_url_secondary: null,
        deleted: false,
        deleted_at: null,
        ...data
    };
}
