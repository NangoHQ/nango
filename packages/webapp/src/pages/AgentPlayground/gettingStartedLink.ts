import { callsIntegration } from './toolDisplay';

import type { PlaygroundMessage } from '@/store/agentPlaygroundChat';

type ToolPart = Extract<PlaygroundMessage['parts'][number], { type: 'dynamic-tool' }>;

function reachedApp(part: ToolPart): boolean {
    if (part.state !== 'output-available' || !callsIntegration(part.toolName, part.input)) {
        return false;
    }
    // The proxy hands a provider's error response back as a normal result.
    const status = (part.output as { status?: unknown } | undefined)?.status;
    return part.toolName !== 'nango_proxy' || (typeof status === 'number' && status < 400);
}

function hasCompletedIntegrationCall(message: PlaygroundMessage): boolean {
    return message.role === 'assistant' && message.parts.some((part) => part.type === 'dynamic-tool' && reachedApp(part));
}

export function playgroundChatProperties(chatId: string, sessionId: string | undefined): { chat_id: string; agent_session_id?: string } {
    return { chat_id: chatId, ...(sessionId ? { agent_session_id: sessionId } : {}) };
}

export function reachedIntegration(messages: PlaygroundMessage[], isLastReplySettled: boolean): boolean {
    const last = messages.at(-1);
    return messages.some((message) => hasCompletedIntegrationCall(message) && (message !== last || isLastReplySettled));
}
