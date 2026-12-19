import { stringifyError } from '@nangohq/utils';

import type { JsonValue } from 'type-fest';

export class NangoInternalError extends Error {
    public type: string;

    // -- Legacy stuff to remove
    public status: number = 500;
    public payload: Record<string, unknown> = {};

    constructor(type: string, options?: { cause?: unknown }) {
        super(type, options);
        this.type = type;
    }

    // For compat with NangoError
    // If we end up needing it we could pass use options as payload
    public setPayload(payload: any) {
        this.payload = payload;
    }
}

export class AuthCredentialsError extends NangoInternalError {
    constructor(type: string, options?: { cause?: unknown }) {
        super(type, options);

        const cause = options?.cause;
        const causeMessage = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined;
        if (causeMessage) {
            this.message = causeMessage;
        }
    }
}

export class ConnectionCreationCappedError extends NangoInternalError {
    constructor() {
        super('resource_capped');
        this.status = 400;
        this.message = 'Reached maximum number of allowed connections. Upgrade your plan to get rid of connection limits.';
    }
}

const CATALOG_INSTALL_GUIDE = 'https://nango.dev/docs/guides/platform/self-hosting/install-integration-catalog';

/** A catalog template isn't in the catalog this version of Nango was built with. */
export class TemplateNotInCatalogError extends NangoInternalError {
    constructor(name: string) {
        super('template_not_found');
        this.status = 404;
        this.message = `'${name}' isn't in the catalog.`;
    }
}

/**
 * A catalog template's file couldn't be copied from the templates bucket, usually because the catalog that matches
 * this version of Nango isn't installed there (self-managed instances install it themselves).
 */
export class TemplateFilesUnavailableError extends NangoInternalError {
    constructor(path: string) {
        super('template_files_unavailable');
        this.status = 503;
        this.message = `Couldn't copy ${path} from the templates bucket. On a self-managed instance, install the integration catalog that matches this version of Nango: ${CATALOG_INSTALL_GUIDE}`;
    }
}

export class NangoError extends NangoInternalError {
    public additional_properties?: Record<string, JsonValue> | undefined = undefined;
    public override readonly message: string;

    constructor(type: string, payload = {}, status?: number, additional_properties?: Record<string, JsonValue>) {
        super(type);

        this.payload = payload;
        this.additional_properties = additional_properties;

        if (status) {
            this.status = status;
        }

        switch (type) {
            case 'missing_auth_header':
                this.status = 401;
                this.message = 'Authentication failed. The request is missing the Authorization header.';
                break;

            case 'malformed_auth_header':
                this.status = 401;
                this.message = 'Authentication failed. The Authorization header is malformed.';
                break;

            case 'unknown_account':
                this.status = 401;
                this.message = 'Authentication failed. The provided authorization header does not match any account.';
                break;

            case 'invalid_secret_key':
                this.status = 401;
                this.message = 'Authentication failed. The provided secret key is invalid.';
                break;

            case 'invalid_secret_key_format':
                this.status = 401;
                this.message = 'Authentication failed. The provided secret key is not a UUID v4.';
                break;

            case 'plan_not_found':
                this.status = 500;
                this.message = 'No plan was found for this account. Please contact support.';
                break;

            case 'invalid_connect_session_token_format':
                this.status = 401;
                this.message = 'Authentication failed. The provided connect session token is not following correct format: nango_connect_session_RANDOM)';
                break;

            case 'missing_public_key':
                this.status = 401;
                this.message = 'Authentication failed. The request is missing a valid public key parameter.';
                break;

            case 'invalid_public_key':
                this.status = 401;
                this.message = 'Authentication failed. The provided public key is not a UUID v4.';
                break;

            case 'unknown_connect_session_token':
                this.status = 401;
                this.message = 'Authentication failed. The provided connect session token does not match any account.';
                break;

            case 'connect_session_browser_mismatch':
                this.status = 401;
                this.message =
                    'Authentication failed. This connect session is bound to the browser it was issued to; start the authorization flow from the browser that received the session.';
                break;

            case 'connect_session_browser_binding_unavailable':
                this.status = 500;
                this.message =
                    'Connect session browser binding is enabled but no signing key is configured. Set NANGO_CONNECT_SESSION_BINDING_SECRET or NANGO_ENCRYPTION_KEY.';
                break;

            case 'invalid_agent_session_token_format':
                this.status = 401;
                this.message = 'Authentication failed. The provided agent session token is not following correct format: nango_agent_session_RANDOM';
                break;

            case 'unknown_agent_session_token':
                this.status = 401;
                this.message = 'Authentication failed. The provided agent session token does not match any account.';
                break;

            case 'agent_session_ended':
                this.status = 401;
                this.message = 'Authentication failed. The agent session has ended or expired. Create a new session to continue.';
                break;

            case 'only_nango_cloud':
                this.status = 401;
                this.message = 'This endpoint is only available for Nango Cloud.';
                break;

            case 'invalid_admin_key':
                this.status = 401;
                this.message = 'Authentication failed. The provided admin key is invalid.';
                break;

            case 'admin_key_configuration':
                this.status = 401;
                this.message = 'The admin key is not configured on the server. Contact the API provider.';
                break;

            case 'user_not_found':
                this.status = 401;
                this.message = 'Authentication failed. The user could not be found.';
                break;

            case 'user_suspended':
                this.status = 400;
                this.message = 'User account is suspended.';
                break;

            case 'account_suspended':
                this.status = 403;
                this.message = 'This account is suspended.';
                break;

            case 'missing_body':
                this.status = 400;
                this.message = 'Missing request body.';
                break;

            case 'invalid_oauth_scopes':
                this.status = 400;
                this.message = 'The requested OAuth scopes are invalid. OAuth scopes should be comma separated and not an array';
                break;

            case 'invalid_invite_token':
                this.status = 400;
                this.message = 'The invite token is invalid.';
                break;

            case 'missing_api_key':
                this.status = 400;
                this.message = `Missing param 'api_key'.`;
                break;

            case 'missing_app_id':
                this.status = 400;
                this.message = `Missing param 'app_id'.`;
                break;

            case 'missing_custom':
                this.status = 400;
                this.message = `Missing param 'custom'.`;
                break;

            case 'missing_installation_id':
                this.status = 400;
                this.message = `Missing param 'installation_id'.`;
                break;

            case 'missing_basic_username':
                this.status = 400;
                this.message = `Missing param username for basic api authentication.`;
                break;

            case 'missing_access_token':
                this.status = 400;
                this.message = `Missing param 'access_token'.`;
                break;

            case 'missing_expires_at':
                this.status = 400;
                this.message = `Importing an OAuth2 token requires the 'expires_at' parameter. If the token doesn't expire pass in the 'no_expiration' parameter`;
                break;

            case 'invalid_expires_at':
                this.status = 400;
                this.message = `The provided 'expires_at' parameter is invalid. It should be a valid date`;
                break;

            case 'missing_hmac':
                this.status = 400;
                this.message = `Missing param 'hmac'.`;
                break;

            case 'invalid_hmac':
                this.status = 400;
                this.message = `Invalid HMAC signature.`;
                break;

            case 'missing_aws_sigv4_config':
                this.status = 400;
                this.message = `AWS SigV4 integration configuration is missing.`;
                break;

            case 'invalid_aws_sigv4_config':
                this.status = 400;
                this.message = `AWS SigV4 integration configuration is invalid.`;
                break;

            case 'missing_aws_sigv4_service':
                this.status = 400;
                this.message = `AWS SigV4 integration is missing the target AWS service.`;
                break;

            case 'missing_aws_sigv4_sts_endpoint':
                this.status = 400;
                this.message = `AWS SigV4 integration is missing the STS endpoint configuration.`;
                break;

            case 'missing_aws_sigv4_builtin_credentials':
                this.status = 400;
                this.message = `AWS SigV4 built-in mode requires AWS Access Key ID and Secret Access Key.`;
                break;

            case 'missing_aws_sigv4_region':
                this.status = 400;
                this.message = `AWS SigV4 requests require a region.`;
                break;

            case 'missing_aws_sigv4_role_arn':
                this.status = 400;
                this.message = `AWS SigV4 credentials are missing the IAM role ARN.`;
                break;

            case 'missing_aws_sigv4_external_id':
                this.status = 400;
                this.message = `AWS SigV4 credentials are missing the external ID.`;
                break;

            case 'aws_sigv4_sts_request_failed':
                this.status = 502;
                this.message = `Failed to retrieve AWS credentials from the configured STS endpoint.`;
                break;

            case 'missing_provider_config':
                this.status = 400;
                this.message = `Missing param 'provider_config_key'.`;
                break;

            case 'missing_token_url':
                this.status = 400;
                this.message = `Token URL is missing or invalid.`;
                break;

            case 'provider_host_not_allowed':
                this.status = 400;
                this.message = `The URL host is not allowed for this provider.`;
                break;

            case 'provider_config_creation_failure':
                this.status = 500;
                this.message = `Failed to create the Provider Configuration. Please try again.`;
                break;

            case 'unknown_provider_config':
                this.status = 400;
                this.message = `There is no Provider Configuration matching this key.`;
                if (this.payload) {
                    this.message += ` Please make sure this value exists in the Nango dashboard ${JSON.stringify(this.payload, null, 2)}`;
                }
                break;

            case 'action_failure':
                this.status = 400;
                this.message = `Failed to perform the action`;
                break;

            case 'function_failure':
                this.status = 400;
                this.message = `Failed to invoke the function`;
                break;

            case 'webhook_failure':
                this.status = 400;
                this.message = `Failed to perform the webhook`;
                break;

            case 'webhook_rate_limit_exceeded':
                this.status = 429;
                this.message = `The webhook was not executed because this environment reached its webhook dispatch rate limit`;
                break;

            case 'on_event_failure':
                this.status = 400;
                this.message = `Failed to perform the on-event script`;
                break;

            case 'missing_provider_template':
                this.status = 400;
                this.message = `Missing param 'provider'.`;
                break;

            case 'no_syncs_found':
                this.status = 400;
                this.message = `No syncs found given the inputs.`;
                break;

            case 'missing_client_id':
                this.status = 400;
                this.message = `Missing param 'oauth_client_id'.`;
                break;

            case 'missing_client_secret':
                this.status = 400;
                this.message = `Missing param 'oauth_client_secret'.`;
                break;

            case 'missing_app_secret':
                this.status = 400;
                this.message = `Missing param 'app_secret'.`;
                break;

            case 'missing_walmart_seller_id':
                this.status = 400;
                this.message = `Missing connection config param 'sellerId' required for Walmart OAuth.`;
                break;

            case 'missing_connection':
                this.status = 400;
                this.message = `Missing param 'connection_id'.`;
                break;

            case 'missing_connection_id':
                this.status = 400;
                this.message = `Missing param 'connection_id'.`;
                break;

            case 'no_user_credentials':
                this.status = 400;
                this.message = `No user credentials found for GitHub (App OAuth)`;
                break;

            case 'invalid_limit':
                this.status = 400;
                this.message = 'Invalid limit provided. The limit should be a number.';
                break;

            case 'invalid_timestamp':
                this.status = 400;
                this.message = 'Invalid timestamp provided. The timestamp should be an ISO 8601 string, for example 2023-01-01T00:00:00.000Z.';
                break;

            case 'missing_model':
                this.status = 400;
                this.message = `Missing param 'model'.`;
                break;

            case 'unknown_connection':
                this.status = 404;
                this.message = `No connection matching the provided params of 'connection_id' and 'provider_config_key'.`;
                if (this.payload) {
                    this.message += ` Please make sure these values exist in the Nango dashboard ${JSON.stringify(this.payload, null, 2)}`;
                }
                break;

            case 'deputy_token_request_error':
                this.status = 400;
                this.message = `The Deputy API returned an error when requesting or refreshing the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'attio_mcp_token_request_error':
                this.status = 400;
                this.message = `The Attio MCP API returned an error when trying to request an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'attio_mcp_refresh_token_request_error':
                this.status = 400;
                this.message = `The Attio MCP API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'scrollstash_mcp_token_request_error':
                this.status = 400;
                this.message = `The ScrollStash MCP API returned an error when trying to request an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'scrollstash_mcp_refresh_token_request_error':
                this.status = 400;
                this.message = `The ScrollStash MCP API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'linear_mcp_token_request_error':
                this.status = 400;
                this.message = `The Linear MCP API returned an error when trying to request an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : stringifyError(this.payload)}`;
                }
                break;

            case 'linear_mcp_refresh_token_request_error':
                this.status = 400;
                this.message = `The Linear MCP API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : stringifyError(this.payload)}`;
                }
                break;

            case 'sentry_mcp_token_request_error':
                this.status = 400;
                this.message = `The Sentry MCP API returned an error when trying to request an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : stringifyError(this.payload)}`;
                }
                break;

            case 'sentry_mcp_refresh_token_request_error':
                this.status = 400;
                this.message = `The Sentry MCP API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : stringifyError(this.payload)}`;
                }
                break;

            case 'slack_token_request_error':
                this.status = 400;
                this.message = `The Slack API returned an error when trying to request for an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'slack_refresh_token_request_error':
                this.status = 400;
                this.message = `The Slack API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'microsoft_teams_token_request_error':
                this.status = 400;
                this.message = `The Microsoft Teams API returned an error when trying to request an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'microsoft_teams_refresh_token_request_error':
                this.status = 400;
                this.message = `The Microsoft Teams API returned an error when trying to refresh the access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` Error: ${typeof this.payload === 'string' ? this.payload : JSON.stringify(this.payload)}`;
                }
                break;

            case 'microsoft_teams_tenant_id_missing':
                this.status = 400;
                this.message = `The Microsoft Teams connection is missing a tenant ID. Reconnect the integration to populate it from the authenticated user's JWT.`;
                break;

            case 'refresh_token_external_error':
                this.status = 400;
                this.message = `The external API returned an error when trying to refresh the access token. Please try again later.`;
                break;

            case 'request_token_external_error':
                this.status = 400;
                this.message = `The external API returned an error when trying to request for an access token. Please try again later.`;
                if (this.payload) {
                    this.message += ` ${JSON.stringify(this.payload, null, 2)}`;
                }
                break;

            case 'provider_config_edit_not_allowed':
                this.status = 400;
                this.message = 'Provider configuration cannot be edited for API key based authentication.';
                break;

            case 'connection_refresh_exhausted':
                this.status = 424;
                this.message = 'The refresh limit has been reached for this connection.';
                break;

            case 'connection_refresh_backoff':
                this.status = 424;
                this.message = 'A recent refresh attempt failed. Backing off before retrying.';
                break;

            case 'connection_test_failed':
                this.status = status || 400;
                this.message = `The given credentials were found to be invalid${status ? ` and received a ${status} on a test API call` : ''}. Please check the credentials and try again.`;
                break;

            case 'invalid_auth_mode':
                this.status = 400;
                this.message = 'Invalid auth mode. The provider does not support this auth mode.';
                break;

            case 'wrong_auth_mode':
                this.status = 400;
                this.message = 'The provider does not support making requests. Please use the github-app-oauth provider for the request flow.';
                break;

            case 'unknown_provider_template':
                this.status = 400;
                this.message = `No Provider Template matching the 'provider' parameter.`;
                break;

            case 'duplicate_provider_config':
                this.status = 409;
                this.message = `There is already a Provider Configuration matching the param 'provider_config_key'.`;
                break;

            case 'template_already_deployed':
                this.status = 409;
                this.message = 'This template is already deployed on the integration.';
                break;

            case 'missing_required_fields_on_deploy':
                this.status = 400;
                this.message = 'Sync name, provider config key, the file, the models, and the runs fields are required to deploy a sync';
                break;

            case 'deploy_script_security_rejected':
                this.status = 400;
                this.message = 'The deployed script was rejected by a security policy.';
                break;

            case 'file_upload_error':
                this.status = 500;
                this.message = 'Error uploading file. Please contact support with the filename and connection details';
                break;

            case 'error_creating_sync_config':
                this.status = 500;
                this.message = 'Error creating sync config from a deploy. Please contact support with the sync name and connection details';
                break;

            case 'error_updating_sync_schedule_frequency':
                this.status = 500;
                this.message = 'Error updating the sync schedule frequency during a deploy. Please contact support with the sync name';
                break;

            case 'generic_error_support':
                this.status = 500;
                this.message = `An error occurred. Please contact support with this unique id: ${JSON.stringify(this.payload)}`;
                break;

            case 'sync_interval_too_short':
                this.status = 400;
                this.message = 'Sync interval is too short. The minimum interval is 30 seconds.';
                break;

            case 'provider_not_on_account':
                this.status = 400;
                this.message = 'This provider is not on your account. Please add the provider to your account first via the integrations tab.';
                break;

            case 'integration_file_not_found':
                this.status = 404;
                this.message = 'The integration file was not found. Please make sure you have recently deployed the integration file(s).';
                break;

            case 'error_creating_zip_file':
                this.status = 500;
                this.message = 'Error creating a zip of the integration file(s). Make sure you have recently deployed the integration file(s).';
                break;

            case 'sync_script_failure':
                this.message = `The sync script failed with an error: ${stringifyError(this.payload)}`;
                break;

            case 'two_step_credentials_fetch_error':
                this.status = 400;
                this.message = `Error fetching Two Step credentials`;
                if (typeof this.payload === 'string') {
                    this.message += ` Error: ${this.payload}`;
                }
                break;

            case 'invalid_two_step_credentials_second_request':
                this.status = 400;
                this.message = `Error fetching Two Step credentials in the second request`;
                break;

            case 'signature_token_generation_error':
                this.status = 400;
                this.message = `Error generating signature based token`;
                break;

            case 'unsupported_signature_protocol':
                this.status = 400;
                this.message = `Signature protocol not currently supported`;
                break;

            case 'invalid_two_step_credentials':
                this.status = 400;
                this.message = `Invalid credentials provided to create a Two Step connection`;
                break;

            case 'invalid_app_secret':
                this.status = 400;
                this.message = `Invalid app secret key. Please make sure the app secret is correct.`;
                break;

            case 'function_execution_failure':
                this.message = `The function failed with an error.`;
                break;

            case 'action_script_failure':
                this.message = `The action script failed with an error: ${stringifyError(this.payload)}`;
                break;

            case 'webhook_script_failure':
                this.message = `The webhook script failed with an error: ${stringifyError(this.payload)}`;
                break;

            case 'on_event_script_failure':
                this.message = `The on-event script failed with an error: ${stringifyError(this.payload)}`;
                break;

            case 'function_runtime_error':
                this.status = 500;
                this.message = 'The function failed with a runtime error';
                break;

            case 'action_script_runtime_error':
                this.status = 500;
                this.message = 'The action script failed with a runtime error';
                break;

            case 'script_cancelled':
                this.message = 'The script was cancelled';
                break;

            case 'incorrect_param':
                this.status = 400;
                this.message = `The parameter ${this.payload['incorrect'] as string} is invalid. Did you mean ${this.payload['correct'] as string}?`;
                break;

            case 'workos_not_configured':
                this.status = 400;
                this.message = `WorkOS is not configured. Please reach out to support to obtain valid WorkOS credentials.`;
                break;

            case 'account_not_found':
                this.status = 404;
                this.message = `Missing an account name for account login/signup.`;
                break;

            case 'resource_capped':
                this.status = 400;
                // TODO docs link
                this.message =
                    'You have reached the maximum number of integrations with active scripts. Upgrade or deactivate the scripts to create more connections.';
                break;

            case 'deploy_missing_json_schema_model':
                this.status = 400;
                this.message = JSON.stringify(this.payload);
                break;

            case 'invalid_previous_sync_version':
                this.status = 400;
                this.message = `Cannot auto-increment the version for '${this.payload['syncName'] as string}': its previous version ('${this.payload['previousVersion'] as string}') is not a semver (e.g. '1.0.0') or plain number. Specify an explicit version for this deploy.`;
                break;

            case 'invalid_action_input':
                this.status = 400;
                this.message = 'Failed to validate the input passed to the action';
                break;

            case 'invalid_action_output':
                this.status = 400;
                this.message = 'Failed to validate the output passed to the action';
                break;

            case 'invalid_sync_record':
                this.status = 400;
                this.message = 'Failed to validate a record in batchSave';
                break;

            case 'script_output_too_large':
                this.status = 400;
                this.message = 'Script output is too large';
                break;

            case 'sync_job_update_failure':
                this.status = 500;
                this.message = `The sync job results could not be updated: ${JSON.stringify(this.payload)}`;
                break;

            case 'script_invalid_error':
                this.status = 500;
                this.message = `An invalid error of type: ${typeof this.payload}`;
                break;

            case 'script_network_error':
                this.status = 500;
                this.message = 'A network error occurred during an HTTP call';
                break;

            case 'script_http_error':
                this.status = 424;
                this.message = `An error occurred during an HTTP call`;
                break;

            case 'script_api_rate_limit_error':
                this.status = 424;
                this.message = `Script API rate limit exceeded. Your Nango scripts made too many calls to the Nango API within the allowed window. Mitigation: reduce how often scripts run (e.g. lower sync frequency, fewer actions). Need higher limits? Contact Nango support.`;
                break;

            case 'script_internal_error':
                this.status = 500;
                this.message = `An internal error occurred during the script execution`;
                break;

            case 'invalid_inline_source':
                this.status = 400;
                this.message = 'The inline code is not a valid function body';
                break;

            case 'inline_function_timeout':
                this.status = 400;
                this.message = 'The inline code ran longer than allowed';
                break;

            case 'inline_function_unsettled':
                this.status = 400;
                this.message = 'The inline code awaited something that never settles';
                break;

            case 'agent_session_result_not_found':
                this.status = 404;
                this.message = 'The stored agent session result was not found';
                break;

            case 'wsse_token_generation_error':
                this.status = 500;
                this.message = `An error occurred while generating an WSSE token`;
                break;

            case 'script_aborted':
                this.status = 410;
                this.message = `The script was aborted`;
                break;

            case 'concurrent_deployment':
                this.status = 409;
                this.message = 'A deployment is already in progress. Please wait for the current deployment to finish.';
                break;

            case 'webhook_invalid_signature':
                this.status = 401;
                this.message = 'Invalid webhook signature';
                break;

            case 'webhook_missing_signature':
                this.status = 401;
                this.message = 'Missing webhook signature';
                break;

            case 'webhook_missing_token':
                this.status = 401;
                this.message = 'Missing webhook token';
                break;

            case 'webhook_invalid_secret':
                this.status = 400;
                this.message = 'Invalid webhook secret configuration';
                break;

            case 'webhook_invalid_body':
                this.status = 400;
                this.message = 'Invalid webhook body';
                break;

            case 'webhook_missing_shop_domain':
                this.status = 400;
                this.message = 'Webhook is missing the shop domain header';
                break;

            case 'webhook_missing_nango_connection_id':
                this.status = 400;
                this.message = 'Webhook is missing the Nango connection id';
                break;

            case 'webhook_no_connection':
                this.status = 400;
                this.message = 'No connection found for this webhook';
                break;

            case 'webhook_oauth2webhook_failed':
                this.status = 500;
                this.message = 'Failed to finish the connection from the webhook';
                break;

            case 'webhook_invalid_payload':
                this.status = 400;
                this.message = 'Invalid webhook payload';
                break;

            case 'webhook_missing_connection_id':
                this.status = 400;
                this.message = 'Webhook payload is missing nangoConnectionId';
                break;

            case 'webhook_no_connection_or_existing_installation_id':
                this.status = 400;
                this.message = 'No connection or existing installation_id';
                break;

            case 'webhook_unknown_provider':
                this.status = 400;
                this.message = 'Unknown provider';
                break;

            case 'no_default_api_secret':
                this.status = status ?? 500;
                this.message = 'Environment does not have a default API secret';
                break;

            case 'function_runtime_out_of_memory':
                this.status = 500;
                this.message = 'The function runtime ran out of memory';
                break;

            case 'function_runtime_timed_out':
                this.status = 500;
                this.message = 'The function runtime timed out';
                break;

            case 'function_runtime_other':
                this.status = 500;
                this.message = 'An unknown error occurred with the function runtime';
                break;

            case 'function_runtime_event_age_exceeded':
                this.status = 500;
                this.message = 'The function was not started because it waited too long to run';
                break;

            case 'execution_timeout':
                this.status = 500;
                this.message = 'The function was killed because it exceeded the maximum execution time allowed without completing or saving a checkpoint';
                break;

            case 'followupboss_token_request_error':
                this.status = 500;
                this.message = 'Follow Up Boss token request failed.';
                break;

            case 'followupboss_refresh_token_request_error':
                this.status = 500;
                this.message = 'Follow Up Boss token refresh failed.';
                break;

            case 'client_credentials_fetch_error':
                this.status = 400;
                this.message = `Failed to fetch client credentials token: ${JSON.stringify(this.payload)}`;
                break;

            case 'microsoft_admin_token_request_error':
                this.status = 400;
                this.message = `Microsoft admin token request failed: ${JSON.stringify(this.payload)}`;
                break;

            default:
                this.status = 500;
                this.type = 'unhandled_' + type;
                this.message = `An unhandled error of type '${type}' with payload '${JSON.stringify(this.payload)}' has occurred`;
        }
    }
}

export function isNangoErrorAsJson(obj: unknown): obj is NangoError {
    return Boolean(typeof obj === 'object' && obj && 'payload' in obj && 'type' in obj);
}

export function deserializeNangoError(err: unknown): NangoError | null {
    if (isNangoErrorAsJson(err)) {
        return new NangoError(err['type'], err.payload, err.status, err.additional_properties);
    }
    return null;
}
