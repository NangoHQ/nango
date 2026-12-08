import { callsIntegration } from './toolDisplay';

import type { PlaygroundMessage } from '@/store/agentPlaygroundChat';

function hasCompletedIntegrationCall(message: PlaygroundMessage): boolean {
    return (
        message.role === 'assistant' &&
        message.parts.some((part) => part.type === 'dynamic-tool' && part.state === 'output-available' && callsIntegration(part.toolName, part.input))
    );
}

export function playgroundChatProperties(chatId: string, sessionId: string | undefined): { chat_id: string; agent_session_id?: string } {
    return { chat_id: chatId, ...(sessionId ? { agent_session_id: sessionId } : {}) };
}

export function reachedIntegration(messages: PlaygroundMessage[], isLastReplySettled: boolean): boolean {
    const last = messages.at(-1);
    return messages.some((message) => hasCompletedIntegrationCall(message) && (message !== last || isLastReplySettled));
}
