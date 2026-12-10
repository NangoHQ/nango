import type { LogLevel } from '../logs/messages.js';

export interface SdkLogger {
    level: LogLevel | 'off';
}

export interface UserLogParameters {
    level?: 'info' | 'debug' | 'error' | 'warn' | 'http' | 'verbose' | 'silly';
}
