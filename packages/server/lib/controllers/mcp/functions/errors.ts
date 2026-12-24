import { getLogger } from '@nangohq/utils';

import { InternalMcpError, PublicMcpError } from '../utils.js';

import type { DeployFunctionServiceError, DeployTemplateServiceError, GetDeploymentStatusServiceError } from '../../../services/functionDeployment.service.js';
import type { ListFunctionsError } from '@nangohq/shared';

const logger = getLogger('Server.MCP.Functions');

export function listFunctionsServiceErrorToMcp(error: ListFunctionsError): Error {
    const code = error.code;
    switch (code) {
        case 'integration_not_found':
            return new PublicMcpError(error.message);
        case 'list_failed': {
            logger.error('Failed to list functions', { err: error });
            return new InternalMcpError();
        }
        default: {
            const exhaustiveCheck: never = code;
            logger.error('Unexpected ListFunctionsError code while listing functions', { code: exhaustiveCheck });
            return new InternalMcpError();
        }
    }
}

export function deployFunctionServiceErrorToMcp(error: DeployFunctionServiceError): Error {
    const code = error.code;
    switch (code) {
        case 'custom_code_not_enabled':
        case 'legacy_actions_deprecated':
        case 'customer_api_key_required':
        case 'integration_not_found':
        case 'invalid_request':
        case 'function_error':
            return new PublicMcpError(error.message);
        case 'deployment_creation_failed':
        case 'deployment_failed':
            logger.error('Failed to deploy function', { err: error });
            return new InternalMcpError();
        default: {
            const exhaustiveCheck: never = code;
            logger.error('Unexpected DeployFunctionServiceError code while deploying function', { code: exhaustiveCheck });
            return new InternalMcpError();
        }
    }
}

export function deployTemplateServiceErrorToMcp(error: DeployTemplateServiceError): Error {
    const code = error.code;
    switch (code) {
        case 'legacy_actions_deprecated':
        case 'invalid_request':
        case 'integration_not_found':
        case 'template_not_found':
        case 'ambiguous_function':
        case 'template_already_deployed':
        case 'template_files_unavailable':
            return new PublicMcpError(error.message);
        case 'non_runnable_template':
        case 'template_deployment_failed':
        case 'deployment_record_creation_failed':
            logger.error('Failed to deploy function template', { err: error });
            return new InternalMcpError();
        default: {
            const exhaustiveCheck: never = code;
            logger.error('Unexpected DeployTemplateServiceError code while deploying template', { code: exhaustiveCheck });
            return new InternalMcpError();
        }
    }
}

export function getDeploymentStatusServiceErrorToMcp(error: GetDeploymentStatusServiceError): Error {
    const code = error.code;
    switch (code) {
        case 'deployment_not_found':
            return new PublicMcpError(error.message);
        case 'deployment_status_failed':
            logger.error('Failed to retrieve function deployment status', { err: error });
            return new InternalMcpError();
        default: {
            const exhaustiveCheck: never = code;
            logger.error('Unexpected GetDeploymentStatusServiceError code while retrieving deployment status', { code: exhaustiveCheck });
            return new InternalMcpError();
        }
    }
}
