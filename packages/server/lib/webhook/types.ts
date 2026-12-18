import type { InternalNango } from './internal-nango.js';
import type { HttpRequest } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

export type WebhookRequest = HttpRequest & {
    rawHeaders: Record<string, string>;
    rawBody: string;
};

export type WebhookHandler<T = any> = (
    internalNango: InternalNango,
    headers: Record<string, string>,
    body: T,
    rawBody: string,
    query?: Record<string, string>
) => Promise<Result<WebhookResponse>>;

export interface WebhookResponseOnly {
    content: string | Record<string, any> | null;
    statusCode: number;
}

export interface WebhookResponseWithConnectionIds extends WebhookResponseOnly {
    connectionIds: string[];
}

export interface WebhookResponseWithForward extends WebhookResponseWithConnectionIds {
    toForward: unknown;
}

export interface WebhookResponseNoContent {
    content: null;
    statusCode: 204;
}

/** Answers the provider, e.g. a subscription validation handshake, without forwarding the request. */
export interface WebhookResponseNoForward extends WebhookResponseOnly {
    noForward: true;
}

export interface WebhookForwardGroup {
    connectionIds: string[];
    payload: unknown;
}

/**
 * One forward per group, for batches that mix connections: each connection only receives its own events.
 * A group without connection ids is forwarded without a `connectionId`.
 */
export interface WebhookResponseWithForwardGroups extends WebhookResponseWithConnectionIds {
    forwardGroups: WebhookForwardGroup[];
}

export type WebhookResponse =
    | WebhookResponseOnly
    | WebhookResponseWithConnectionIds
    | WebhookResponseWithForward
    | WebhookResponseNoContent
    | WebhookResponseNoForward
    | WebhookResponseWithForwardGroups;

export type WebhookHandlersMap = Record<string, WebhookHandler>;

export interface AirtableWebhookReference {
    base: {
        id: string;
    };
    webhook: {
        id: string;
    };
    timestamp: string;
}

export interface SentryOauthWebhookResponse {
    action: string;
    installation: {
        uuid: string;
    };
    data: {
        installation: {
            app: {
                uuid: string;
                slug: string;
            };
            organization: {
                slug: string;
                id: number;
            };
            uuid: string;
            status: string;
            code: string;
        };
    };
    actor: {
        type: string;
        id: number;
        name: string;
    };
}

interface AttioWebhookEvent {
    event_type:
        | 'record.created'
        | 'record.updated'
        | 'record.deleted'
        | 'record.merged'
        | 'object-attribute.created'
        | 'object-attribute.updated'
        | 'list-entry.created'
        | 'list-entry.deleted'
        | 'list-attribute.created'
        | 'list-attribute.updated'
        | 'list.created'
        | 'list.updated'
        | 'list.deleted'
        | 'note.created'
        | 'note.updated'
        | 'note-content.updated'
        | 'task.created'
        | 'task.updated'
        | 'task.deleted'
        | 'comment.created'
        | 'comment.resolved'
        | 'comment.unresolved'
        | 'comment.deleted'
        | 'workspace-member.created';

    id: {
        workspace_id: string;
        object_id?: string;
        record_id?: string;
        attribute_id?: string;
        list_id?: string;
        entry_id?: string;
        note_id?: string;
        task_id?: string;
        comment_id?: string;
        workspace_member_id?: string;
    };
    actor: {
        type: string;
        id: string;
    };
    duplicate_object_id?: string;
    duplicate_record_id?: string;
    parent_object_id?: string;
    parent_record_id?: string;
    thread_id?: string;
}

export interface AttioWebhook {
    webhook_id: string;
    events: AttioWebhookEvent[];
}

export interface HubSpotWebhook {
    objectId: number;
    propertyName?: string;
    propertyValue?: string;
    changeSource?: string;
    eventId: number;
    subscriptionId: number;
    portalId: number;
    appId?: number;
    occurredAt: number;
    subscriptionType: string;
    attemptNumber: number;
    messageId?: string;
    messageType?: 'MESSAGE' | 'COMMENT';
    primaryObjectId?: string;
    mergedObjectIds?: string[];
    newObjectId?: string;
    numberOfPropertiesMoved?: number;
    sourceId?: string;
    changeFlag?: string;
}

export interface jobdivaWebhookResponse {
    type: 'activity' | 'contact' | 'job' | 'candidate' | 'company';
    operation: 'Insert' | 'Update' | 'delete';
    id: string;
    data: any[];
}

export interface HighLevelWebhookResponse {
    type?: string;
    companyId?: string;
    locationId?: string;
    altId?: string;
    altType?: string;
}

export interface NotionWebhook {
    id: string;
    timestamp: string;
    workspace_id: string;
    subscription_id: string;
    integration_id: string;
    type: string;
    authors: {
        id: string;
        type: 'person' | 'bot' | 'agent';
    }[];
    accessible_by?: {
        id: string;
        type: 'person' | 'bot';
    }[]; // only for public integrations
    attempt_number: number;
    entity: {
        id: string;
        type: 'page' | 'block' | 'database';
    };
    data: Record<string, any>;
}

export interface NotionWebhookVerification {
    verification_token: string;
}

type AffinityEventType =
    | 'list.created'
    | 'list.updated'
    | 'list.deleted'
    | 'list_entry.created'
    | 'list_entry.deleted'
    | 'note.created'
    | 'note.updated'
    | 'note.deleted'
    | 'field.created'
    | 'field.updated'
    | 'field.deleted'
    | 'field_value.created'
    | 'field_value.updated'
    | 'field_value.deleted'
    | 'person.created'
    | 'person.updated'
    | 'person.deleted'
    | 'organization.created'
    | 'organization.updated'
    | 'organization.deleted'
    | 'organization.merged'
    | 'opportunity.created'
    | 'opportunity.updated'
    | 'opportunity.deleted'
    | 'file.created'
    | 'file.deleted'
    | 'reminder.created'
    | 'reminder.updated'
    | 'reminder.deleted';

export interface affinityWebhookResponse {
    type: AffinityEventType;
    body: object;
    sent_at: number;
}

export interface PagerDutyWebhookPayload {
    event: {
        id: string;
        event_type: string;
        resource_type: string;
        occurred_at: string;
        agent: object | null;
        client: object | null;
        data: object;
    };
}

export interface AutotaskWebhookPayload {
    Action?: string;
    Guid?: string;
    EntityType?: string;
    Id?: number;
    Fields?: Record<string, any>;
    EventTime?: string;
    SequenceNumber?: number;
    PersonId?: number;
    [key: string]: any;
}

export interface ConnectWisePsaWebhookPayload {
    MessageId?: string;
    FromUrl?: string;
    CompanyId?: string;
    MemberId?: string;
    Action?: string;
    Type?: string;
    ID?: number;
    ProductInstanceId?: string;
    PartnerId?: string;
    Entity?: string | Record<string, any>;
    Metadata?: {
        key_url?: string;
    };
    CallbackObjectRecId?: number;
    [key: string]: any;
}

export interface ShipStationWebhook {
    resource_url: string;
    resource_type: string;
}

export interface SellsyWebhookPayload {
    eventType: string;
    relatedtype: string;
    ownertype: string;
    timestamp: string;
    event: string;
    ownerid: string;
    relatedid: string;
    thirdtype?: string;
    corpid: string;
    relatedobject: Record<string, any>;
    individual: boolean;
}

interface CalendarInvitee {
    name: string | null;
    email: string | null;
    email_domain: string | null;
    is_external: boolean;
    matched_speaker_display_name?: string | null;
}

interface RecordedBy {
    name: string;
    email: string;
    email_domain: string;
    team: string | null;
}

interface Speaker {
    display_name: string;
    matched_calendar_invitee_email: string | null;
}

interface TranscriptEntry {
    speaker: Speaker;
    text: string;
    timestamp: string;
}

interface DefaultSummary {
    template_name: string | null;
    markdown_formatted: string | null;
}

interface Assignee {
    name: string | null;
    email: string | null;
    team: string | null;
}

interface ActionItem {
    description: string;
    user_generated: boolean;
    completed: boolean;
    recording_timestamp: string;
    recording_playback_url: string;
    assignee: Assignee;
}

interface CRMContact {
    name: string;
    email: string;
    record_url: string;
}

interface CRMCompany {
    name: string;
    record_url: string;
}

interface CRMDeal {
    name: string;
    amount: number;
    record_url: string;
}

interface CRMMatches {
    contacts: CRMContact[];
    companies: CRMCompany[];
    deals: CRMDeal[];
    error: string | null;
}

export interface GongWebhookPayload {
    callData: Record<string, any>;
    isTest: boolean;
}

export interface FolkWebhookPayload {
    id: string;
    type: string;
    createdAt: string;
    source: string;
    data: Record<string, any>;
}

export interface FathomWebhookResponse {
    title: string;
    meeting_title: string | null;
    recording_id: number;
    url: string;
    share_url: string;
    created_at: string;
    scheduled_start_time: string;
    scheduled_end_time: string;
    recording_start_time: string;
    recording_end_time: string;
    calendar_invitees_domains_type: 'only_internal' | 'one_or_more_external';
    transcript_language: string;
    calendar_invitees: CalendarInvitee[];
    recorded_by: RecordedBy;
    transcript: TranscriptEntry[] | null;
    default_summary?: DefaultSummary;
    action_items: ActionItem[] | null;
    crm_matches?: CRMMatches;
}

/** https://learn.microsoft.com/en-us/graph/api/resources/changenotification */
export interface MicrosoftGraphNotification {
    id?: string;
    subscriptionId?: string;
    subscriptionExpirationDateTime?: string;
    clientState?: string | null;
    changeType?: 'created' | 'updated' | 'deleted' | (string & {});
    lifecycleEvent?: 'reauthorizationRequired' | 'subscriptionRemoved' | 'missed' | (string & {});
    resource?: string;
    tenantId?: string;
    resourceData?: {
        id?: string;
        '@odata.type'?: string;
        '@odata.id'?: string;
        organizationId?: string;
    };
}

export interface MicrosoftGraphNotificationPayload {
    value?: MicrosoftGraphNotification[];
}

/** https://developer.okta.com/docs/concepts/event-hooks/#sample-event-delivery-payload */
export interface OktaEventHookPayload {
    eventType: 'com.okta.event_hook' | (string & {});
    eventTypeVersion?: string;
    cloudEventsVersion?: string;
    /** `https://{oktaDomain}/api/v1/eventHooks/{eventHookId}` */
    source: string;
    eventId?: string;
    eventTime?: string;
    contentType?: string;
    data?: {
        events?: OktaLogEvent[];
    };
}

export interface OktaLogEvent {
    uuid: string;
    published: string;
    eventType: string;
    displayMessage?: string;
    severity?: string;
    actor?: { id: string; type: string; alternateId?: string; displayName?: string };
    target?: { id: string; type: string; alternateId?: string; displayName?: string }[];
    [key: string]: unknown;
}

/**
 * Event-based webhooks carry `type` and `data`. Field-based (global) webhooks carry `employees` instead.
 * https://documentation.bamboohr.com/docs/event-based-webhooks
 */
export interface BambooHrWebhookPayload {
    type?:
        | 'employee.created'
        | 'employee.updated'
        | 'employee.deleted'
        | 'company.updated'
        | 'company.deleted'
        | 'company-integrations.updated'
        | (string & {});
    timestamp?: string;
    data?: {
        companyId?: string;
        employeeId?: string;
        changedFields?: string[];
    };
    employees?: {
        id: string;
        action: 'Created' | 'Updated' | 'Deleted' | (string & {});
        timestamp?: string;
        changedFields?: string[];
        fields?: Record<string, unknown>;
    }[];
}

export interface LayloWebhookPayload {
    type: 'rsvp' | 'opt_out' | (string & {});
    email?: string;
    phoneNumber?: string;
    productId?: string;
    creatorId?: string;
}

export interface JobberWebhookPayload {
    data: {
        webHookEvent: {
            topic: string;
            appId: string;
            accountId: string;
            itemId: string;
            occurredAt: string;
        };
    };
}

export interface GranolaWebhookPayload {
    event_id: string;
    event_type: 'note.generated' | 'note.edited' | 'note.access_granted';
    note_id: string;
    occurred_at: string;
    data?: {
        changed_fields: string[];
    };
}

export interface ZoomWebhookPayload {
    event: string;
    event_ts: number;
    payload: {
        account_id?: string;
        // Only present on the `endpoint.url_validation` handshake.
        plainToken?: string;
        object?: Record<string, any>;
    };
}

export interface CommandAlkonWebhookEvent {
    entityRef?: string;
    itemRef?: string;
    itemTypeId?: string;
    changeType?: string;
    timestamp?: string;
    detail?: Record<string, unknown>;
    metaData?: Record<string, unknown>;
    payload?: Record<string, unknown>;
}

// https://developers.docusign.com/platform/webhooks/connect/json-sim-event-model
export interface DocusignWebhookEvent {
    event?: string;
    apiVersion?: string;
    uri?: string;
    retryCount?: number;
    configurationId?: number;
    generatedDateTime?: string;
    data?: {
        accountId?: string;
        userId?: string;
        envelopeId?: string;
        recipientId?: string;
        envelopeSummary?: Record<string, unknown>;
    };
}

export interface ZohoCrmWebhookPayload {
    server_time?: number;
    query_params?: Record<string, string>;
    module?: string;
    resource_uri?: string;
    ids?: string[];
    affected_fields?: unknown[];
    affected_values?: { record_id: string; values: Record<string, unknown> }[];
    operation?: string;
    channel_id?: string;
    token?: string;
}

/** https://docs.incident.io/api-reference/webhooks */
export interface IncidentIoWebhookPayload {
    event_type: string;
    [key: string]: unknown;
}

/** https://clerk.com/docs/webhooks/overview */
export interface ClerkWebhookPayload {
    type: string;
    object: 'event';
    data: Record<string, unknown>;
    timestamp: number;
    instance_id: string;
}

/** https://resend.com/docs/dashboard/webhooks/introduction */
export interface ResendWebhookPayload {
    type: string;
    created_at: string;
    data: Record<string, unknown>;
}

/** https://platform.openai.com/docs/guides/webhooks */
export interface OpenAIWebhookPayload {
    id: string;
    object: 'event';
    type: string;
    created_at: number;
    data: Record<string, unknown>;
}

/**
 * The body of a PostHog webhook destination is a template the user can edit. The default one sends the
 * captured event, whose name is `event.event`, for example `$pageview`.
 * https://posthog.com/docs/data-pipelines/destinations/webhook
 */
export interface PostHogWebhookPayload {
    event?: { uuid?: string; event?: string; distinct_id?: string; properties?: Record<string, unknown>; timestamp?: string; url?: string };
    person?: Record<string, unknown>;
    [key: string]: unknown;
}
