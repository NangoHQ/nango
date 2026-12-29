import { describe, expect, it } from 'vitest';

import { NangoError } from './error.js';

import type { ActionExecutionError, DeployErrorCode } from '@nangohq/types';

type ActionErrorCode = Exclude<ActionExecutionError['error']['code'], `unhandled_${string}`>;

const actionCodes: Record<ActionErrorCode, true> = {
    action_failure: true,
    action_script_failure: true,
    action_script_runtime_error: true,
    function_runtime_error: true,
    invalid_action_input: true,
    invalid_action_output: true,
    execution_timeout: true,
    script_aborted: true,
    script_internal_error: true,
    script_invalid_error: true,
    script_network_error: true,
    script_output_too_large: true,
    function_runtime_out_of_memory: true,
    function_runtime_timed_out: true,
    function_runtime_other: true,
    function_runtime_event_age_exceeded: true,
    script_http_error: true,
    script_api_rate_limit_error: true
};

const deployCodes: Record<DeployErrorCode, true> = {
    concurrent_deployment: true,
    unknown_provider_config: true,
    invalid_previous_sync_version: true,
    deploy_script_security_rejected: true,
    deploy_missing_json_schema_model: true,
    file_upload_error: true,
    error_creating_sync_config: true,
    error_updating_sync_schedule_frequency: true
};

describe('NangoError', () => {
    it.each(['plan_not_found', 'error_updating_sync_schedule_frequency'])('keeps %s as its code', (type) => {
        const err = new NangoError(type);

        expect(err.type).toBe(type);
        expect(err.status).toBe(500);
    });

    it.each([...Object.keys(actionCodes), ...Object.keys(deployCodes)])('has a case for typed code %s', (type) => {
        expect(new NangoError(type).type).toBe(type);
    });
});
