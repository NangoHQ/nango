import type {
    ConfirmEmail,
    CreateAccountApiKey,
    DeleteAccountApiKey,
    GetEmailByExpiredToken,
    GetEmailByUuid,
    GetManagedCallback,
    GetManagedEmailVerification,
    GetOnboardingAccountDiscovery,
    ListAccountApiKeys,
    PostForgotPassword,
    PostLogout,
    PostManagedEmailVerification,
    PostManagedSignup,
    PostOnboardingRequestInvite,
    PostSignin,
    PostSignup,
    PutResetPassword
} from './account/api.js';
import type { GetAsyncActionResult, GetPublicV1, PostInternalInvokeFunction, PostPublicTriggerAction } from './action/api.js';
import type { PostImpersonate } from './admin/http.api.js';
import type { DeleteAgentSession, GetAgentSessionTools, PostAgentSessions } from './agent/api.js';
import type { GetAgentSessionMcp, PostAgentSessionMcp } from './agent/mcp.api.js';
import type { PostAgentPlaygroundChat } from './agent/playground.api.js';
import type { PostAgentSignup, PostAgentSignupClaim, PostAgentSignupClaimGoogle, PostAgentSignupClaimInfo } from './agentSignup/api.js';
import type { EndpointMethod } from './api.js';
import type { GetAuditTrail, GetAuditTrailExport } from './audit-trail/api.js';
import type {
    PostPublicApiKeyAuthorization,
    PostPublicAwsSigV4Authorization,
    PostPublicBasicAuthorization,
    PostPublicBillAuthorization,
    PostPublicJwtAuthorization,
    PostPublicOauthOutboundAuthorization,
    PostPublicSignatureAuthorization,
    PostPublicTbaAuthorization,
    PostPublicTwoStepAuthorization,
    PostPublicUnauthenticatedAuthorization
} from './auth/http.api.js';
import type { GetPublicCatalogFunction, GetPublicCatalogFunctions, GetPublicCatalogProvider, GetPublicCatalogProviders } from './catalog/api.js';
import type { PostCliTelemetry } from './cli/api.js';
import type { GetPublicClientMetadata } from './clientMetadata/http.api.js';
import type {
    DeleteConnectSession,
    GetConnectSession,
    PostConnectSessions,
    PostInternalConnectSessions,
    PostPublicConnectSessionsReconnect,
    PostPublicConnectTelemetry
} from './connect/api.js';
import type {
    DeleteConnection,
    DeletePublicConnection,
    GetConnection,
    GetConnections,
    GetConnectionsCount,
    GetPublicConnection,
    GetPublicConnections,
    PatchConnection,
    PatchPublicConnection,
    PostConnectionRefresh,
    PostPublicConnection
} from './connection/api/get.js';
import type { PostConnectionMetadata, SetMetadata, UpdateMetadata } from './connection/api/metadata.js';
import type { GetConnectUISettings, PutConnectUISettings } from './connectUISettings/api.js';
import type { PostDeploy, PostDeployConfirmation, PostDeployInternal } from './deploy/api.js';
import type {
    CreateApiKey,
    DeleteApiKey,
    DeleteEnvironment,
    DeletePublicApiKey,
    DeletePublicEnvironment,
    GetEnvironment,
    GetEnvironments,
    GetPublicApiKey,
    GetPublicApiKeys,
    GetPublicEnvironment,
    GetPublicEnvironments,
    ListApiKeys,
    PatchApiKey,
    PatchEnvironment,
    PatchPublicApiKey,
    PatchPublicEnvironment,
    PostEnvironment,
    PostPublicApiKey,
    PostPublicEnvironment,
    PostPublicRotateWebhookSigningKey,
    PostRotateWebhookSigningKey
} from './environment/api/index.js';
import type { PatchWebhook } from './environment/api/webhook.js';
import type { PostEnvironmentVariables } from './environment/variable/api.js';
import type { PatchFlowDisable, PatchFlowEnable, PatchFlowFrequency, PostPreBuiltDeploy, PutUpgradePreBuiltFlow } from './flow/http.api.js';
import type {
    DeleteFunctionVariant,
    DeleteIntegrationFunction,
    DeletePublicIntegrationFunction,
    GetFunction,
    GetFunctionDeployment,
    GetFunctionDryrun,
    GetFunctionInvocation,
    GetFunctions,
    GetIntegrationFunction,
    GetIntegrationFunctions,
    GetIntegrationTemplates,
    GetProviderTemplateCode,
    GetProviderTemplates,
    GetPublicIntegrationFunction,
    GetPublicIntegrationFunctions,
    GetPublicProviderTemplateCode,
    GetPublicProviderTemplates,
    PatchConnectionFunction,
    PatchFunction,
    PatchFunctionVariant,
    PostFunctionCompile,
    PostFunctionDeployment,
    PostFunctionDeploymentBundle,
    PostFunctionDeploymentBundlePreview,
    PostFunctionDeploymentResult,
    PostFunctionDryrun,
    PostFunctionDryrunResult,
    PostFunctionInvocation,
    PostFunctionVariant,
    PostToolCall
} from './functions/api.js';
import type {
    GetAgentGettingStarted,
    GetGettingStarted,
    PatchGettingStarted,
    PostAgentGettingStartedDismiss,
    PostAgentGettingStartedRestart
} from './gettingStarted/api.js';
import type { GetInstallation } from './installation/api.js';
import type {
    DeleteIntegration,
    DeletePublicIntegration,
    GetFunctionCode,
    GetIntegration,
    GetIntegrationFlows,
    GetPublicFunctionCode,
    GetPublicIntegration,
    GetPublicListIntegrations,
    PatchIntegration,
    PatchPublicIntegration,
    PostIntegration,
    PostPublicIntegration,
    PostPublicQuickstartIntegration
} from './integration/api.js';
import type { DeleteInvite, GetInvite, PostInvite } from './invitations/api.js';
import type { GetOperation, PostInsights, SearchFilters, SearchMessages, SearchOperations } from './logs/api.js';
import type { GetConnectionToolsMcp, PostConnectionToolsMcp } from './mcp/api.js';
import type { GetMeta } from './meta/api.js';
import type { DeleteMFA, GetMFAStatus, PostMFAActivation, PostMFAEnrollment, PostMFALoginVerification, PostMFARecoveryCodes } from './mfa/api.js';
import type { GetPlainHmac } from './plain/api.js';
import type {
    DeleteSpendAlert,
    GetBillingPeriodCosts,
    GetBillingUsage,
    GetBillingUsageTopDimensionValues,
    GetOverdueInvoices,
    GetProjectedCosts,
    GetSpendAlert,
    GetUpcomingInvoice,
    PostPlanChange,
    PutBillingInvoicingDetails,
    PutSpendAlert
} from './plans/http.api.js';
import type { GetProvider, GetProviders, GetPublicProvider, GetPublicProviders } from './providers/api.js';
import type { AllPublicProxy } from './proxy/http.api.js';
import type { GetConnectionRecordModels, GetConnectionRecords, GetPublicRecords, PatchPublicPruneRecords } from './record/api.js';
import type { GetPublicScriptsConfig } from './scripts/http.api.js';
import type {
    GetSharedCredentialsProvider,
    GetSharedCredentialsProviders,
    PatchSharedCredentialsProvider,
    PostSharedCredentialsProvider
} from './sharedCredentials/api.js';
import type {
    GetConnectionSyncs,
    GetPublicSyncStatus,
    PostPublicSyncPause,
    PostPublicSyncStart,
    PostPublicTrigger,
    PutPublicSyncConnectionFrequency
} from './sync/api.js';
import type { DeleteTeamUser, GetTeam, PatchTeamUser, PutTeam } from './team/api.js';
import type { GetUser, PatchUser, PutUserPassword } from './user/api.js';
import type { PostPublicWebhook } from './webhooks/http.api.js';

export type PublicApiEndpoints =
    | SetMetadata
    | UpdateMetadata
    | PostDeploy
    | PostDeployConfirmation
    | PostPublicTrigger
    | PostPublicTbaAuthorization
    | PostPublicJwtAuthorization
    | PostPublicUnauthenticatedAuthorization
    | PostPublicApiKeyAuthorization
    | PostPublicBasicAuthorization
    | GetPublicProviders
    | GetPublicProvider
    | GetPublicCatalogProviders
    | GetPublicCatalogProvider
    | GetPublicCatalogFunctions
    | GetPublicCatalogFunction
    | GetPublicListIntegrations
    | GetPublicIntegration
    | DeletePublicIntegration
    | PostConnectSessions
    | PostAgentSessions
    | PostAgentSignup
    | GetAgentSessionTools
    | DeleteAgentSession
    | PostAgentSessionMcp
    | GetAgentSessionMcp
    | PostConnectionToolsMcp
    | GetConnectionToolsMcp
    | PostPublicConnectSessionsReconnect
    | GetPublicConnections
    | GetPublicConnection
    | GetConnectSession
    | DeleteConnectSession
    | PostDeployInternal
    | PostPublicBillAuthorization
    | DeletePublicConnection
    | DeleteConnection
    | PostPublicSignatureAuthorization
    | PostPublicTwoStepAuthorization
    | PostPublicWebhook
    | GetPublicClientMetadata
    | GetPublicRecords
    | PatchPublicPruneRecords
    | GetPublicScriptsConfig
    | PostPublicConnectTelemetry
    | PostCliTelemetry
    | PutPublicSyncConnectionFrequency
    | PostPublicIntegration
    | PostPublicQuickstartIntegration
    | PatchPublicIntegration
    | GetAsyncActionResult
    | PostPublicOauthOutboundAuthorization
    | PostPublicAwsSigV4Authorization
    | PostPublicConnection
    | PatchPublicConnection
    | PostPublicSyncStart
    | PostPublicSyncPause
    | GetPublicSyncStatus
    | GetPublicV1
    | PostPublicTriggerAction
    | PostFunctionCompile
    | GetFunction
    | GetFunctions
    | PatchFunction
    | PostFunctionDryrun
    | GetFunctionDryrun
    | PostFunctionDryrunResult
    | PostFunctionDeployment
    | GetFunctionDeployment
    | PostFunctionDeploymentResult
    | PostFunctionInvocation
    | PostFunctionVariant
    | PatchFunctionVariant
    | PatchConnectionFunction
    | DeleteFunctionVariant
    | GetFunctionInvocation
    | PostFunctionDeploymentBundle
    | PostFunctionDeploymentBundlePreview
    | GetPublicFunctionCode
    | GetPublicIntegrationFunctions
    | GetPublicIntegrationFunction
    | PostToolCall
    | DeletePublicIntegrationFunction
    | GetPublicProviderTemplates
    | GetPublicProviderTemplateCode
    | PostPublicRotateWebhookSigningKey
    | AllPublicProxy
    | PostPublicEnvironment
    | PatchPublicEnvironment
    | DeletePublicEnvironment
    | GetPublicEnvironment
    | GetPublicEnvironments
    | GetPublicApiKey
    | GetPublicApiKeys
    | PostPublicApiKey
    | PatchPublicApiKey
    | DeletePublicApiKey;

export type PrivateApiEndpoints =
    | GetAuditTrail
    | GetAuditTrailExport
    | ListAccountApiKeys
    | CreateAccountApiKey
    | DeleteAccountApiKey
    | ConfirmEmail
    | PostSignup
    | PostSignin
    | PostLogout
    | GetTeam
    | PutTeam
    | PostPlanChange
    | PutBillingInvoicingDetails
    | GetOverdueInvoices
    | GetBillingUsage
    | GetBillingUsageTopDimensionValues
    | GetUpcomingInvoice
    | GetBillingPeriodCosts
    | GetProjectedCosts
    | GetSpendAlert
    | PutSpendAlert
    | DeleteSpendAlert
    | GetUser
    | PatchUser
    | PutUserPassword
    | PostInvite
    | DeleteInvite
    | DeleteTeamUser
    | PatchTeamUser
    | PostInsights
    | PostForgotPassword
    | PutResetPassword
    | SearchOperations
    | GetOperation
    | SearchMessages
    | SearchFilters
    | PostInternalConnectSessions
    | GetIntegrationFlows
    | GetIntegrationFunction
    | GetIntegrationFunctions
    | GetFunctionCode
    | DeleteIntegrationFunction
    | GetIntegrationTemplates
    | GetProviderTemplates
    | GetProviderTemplateCode
    | DeleteIntegration
    | PatchIntegration
    | GetIntegration
    | PostIntegration
    | GetConnections
    | GetConnectionsCount
    | GetConnection
    | PatchConnection
    | PostConnectionMetadata
    | GetConnectionRecordModels
    | GetConnectionRecords
    | GetConnectionSyncs
    | GetInvite
    | PostAgentSignupClaimInfo
    | PostAgentSignupClaim
    | PostAgentSignupClaimGoogle
    | GetInstallation
    | GetMeta
    | GetEmailByExpiredToken
    | GetEmailByUuid
    | GetManagedCallback
    | GetManagedEmailVerification
    | GetOnboardingAccountDiscovery
    | PostOnboardingRequestInvite
    | PatchFlowDisable
    | PatchFlowEnable
    | PatchFlowFrequency
    | PutUpgradePreBuiltFlow
    | PostConnectionRefresh
    | PostManagedEmailVerification
    | PostManagedSignup
    | PostPreBuiltDeploy
    | PostEnvironment
    | PatchEnvironment
    | DeleteEnvironment
    | GetEnvironments
    | GetEnvironment
    | PostRotateWebhookSigningKey
    | ListApiKeys
    | CreateApiKey
    | DeleteApiKey
    | PatchApiKey
    | PatchWebhook
    | PostEnvironmentVariables
    | PostImpersonate
    | GetSharedCredentialsProviders
    | GetSharedCredentialsProvider
    | PostSharedCredentialsProvider
    | PatchSharedCredentialsProvider
    | GetGettingStarted
    | GetAgentGettingStarted
    | PostAgentGettingStartedRestart
    | PostAgentGettingStartedDismiss
    | PatchGettingStarted
    | GetConnectUISettings
    | PutConnectUISettings
    | GetProviders
    | GetProvider
    | PostInternalInvokeFunction
    | GetMFAStatus
    | PostMFAEnrollment
    | PostMFAActivation
    | PostMFARecoveryCodes
    | PostMFALoginVerification
    | DeleteMFA
    | GetPlainHmac
    | PostAgentPlaygroundChat;

export type APIEndpoints = PrivateApiEndpoints | PublicApiEndpoints;

/**
 * Automatically narrow endpoints type with Method + Path
 */
export type APIEndpointsPicker<TMethod extends EndpointMethod, TPath extends APIEndpoints['Path']> = Extract<APIEndpoints, { Method: TMethod; Path: TPath }>;

/**
 * Automatically narrow endpoints type with Path
 * Useful to get allowed methods
 */
export type APIEndpointsPickerWithPath<TPath extends APIEndpoints['Path']> = Extract<APIEndpoints, { Path: TPath }>;
