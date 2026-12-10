import { describe, expect, it } from 'vitest';

import { reachedIntegration } from './gettingStartedLink.js';

import type { PlaygroundMessage } from '../../store/agentPlaygroundChat.js';

type ToolPart = Extract<PlaygroundMessage['parts'][number], { type: 'dynamic-tool' }>;

const user = (id: string): PlaygroundMessage => ({ id, role: 'user', parts: [{ type: 'text', text: 'Hi' }] });
const reply = (id: string, ...parts: PlaygroundMessage['parts']): PlaygroundMessage => ({ id, role: 'assistant', parts });
const toolCall = (toolName: string, state: 'output-available' | 'output-error'): ToolPart =>
    state === 'output-available'
        ? { type: 'dynamic-tool', toolName, toolCallId: toolName, state, input: {}, output: {} }
        : { type: 'dynamic-tool', toolName, toolCallId: toolName, state, input: {}, errorText: 'boom' };
const proxyCall = (status: number): ToolPart => ({
    type: 'dynamic-tool',
    toolName: 'nango_proxy',
    toolCallId: `proxy-${status}`,
    state: 'output-available',
    input: { method: 'GET', path: '/me' },
    output: { status, body: {} }
});

describe('reachedIntegration', () => {
    it('is false until a reply has a completed integration call', () => {
        expect(reachedIntegration([user('u1'), reply('r1', { type: 'text', text: 'Hello' })], true)).toBe(false);
        expect(reachedIntegration([user('u1'), reply('r1', toolCall('gmail__list_emails', 'output-available'))], true)).toBe(true);
    });

    it('ignores failed calls and the integration set-up step', () => {
        const messages = [user('u1'), reply('r1', toolCall('set_up_integrations', 'output-available'), toolCall('gmail__list_emails', 'output-error'))];

        expect(reachedIntegration(messages, true)).toBe(false);
    });

    it('ignores tool search and the connect step, which finish before any app is used', () => {
        const messages = [user('u1'), reply('r1', toolCall('nango_tool_search', 'output-available'), toolCall('nango_create_connection', 'output-available'))];

        expect(reachedIntegration(messages, true)).toBe(false);
    });

    it('counts proxy requests and tools run through nango_execute', () => {
        const executed: ToolPart = {
            type: 'dynamic-tool',
            toolName: 'nango_execute',
            toolCallId: 'execute',
            state: 'output-available',
            input: { tool: 'google-calendar__list_events' },
            output: {}
        };

        expect(reachedIntegration([user('u1'), reply('r1', executed)], true)).toBe(true);
        expect(reachedIntegration([user('u1'), reply('r1', proxyCall(200))], true)).toBe(true);
    });

    it('ignores a proxy request the provider answered with an error', () => {
        expect(reachedIntegration([user('u1'), reply('r1', proxyCall(403))], true)).toBe(false);
    });

    it('waits for the last reply to settle', () => {
        const messages = [user('u1'), reply('r1', toolCall('gmail__list_emails', 'output-available'))];

        expect(reachedIntegration(messages, false)).toBe(false);
        expect(reachedIntegration(messages, true)).toBe(true);
    });

    it('stays true while a later reply streams', () => {
        const messages = [user('u1'), reply('r1', toolCall('gmail__list_emails', 'output-available')), user('u2'), reply('r2')];

        expect(reachedIntegration(messages, false)).toBe(true);
    });
});
