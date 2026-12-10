import type { CheckpointRange, RunnerOutputError, TelemetryBag } from '@nangohq/types';

export class ExecutionError extends Error {
    type: string;
    payload: RunnerOutputError['payload'];
    status: RunnerOutputError['status'];
    additional_properties: RunnerOutputError['additional_properties'];
    telemetryBag: TelemetryBag;
    checkpoints?: CheckpointRange | undefined;

    constructor(payload: RunnerOutputError & { telemetryBag: TelemetryBag; checkpoints?: CheckpointRange | undefined }) {
        super();
        this.type = payload.type;
        this.payload = payload.payload;
        this.status = payload.status;
        this.additional_properties = payload.additional_properties;
        this.telemetryBag = payload.telemetryBag;
        this.checkpoints = payload.checkpoints;
    }

    toJSON(): RunnerOutputError {
        return {
            type: this.type,
            payload: this.payload,
            status: this.status,
            additional_properties: this.additional_properties
        };
    }
}
