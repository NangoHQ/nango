export interface LicenseBillableConnections {
    /** The connection tag key that holds the organization ID. */
    tag: string;
    /** Connections with one of these values on this tag key are not billed. */
    skip?: { tag: string; values: string[] } | undefined;
}

export interface License {
    version: 1;
    installation_id: string;
    name: string;
    issued_at: string;
    expires_at: string;
    grace_until: string;
    telemetry: boolean;
    /** Present when the installation is billed per organization. */
    billable_connections?: LicenseBillableConnections | undefined;
}
