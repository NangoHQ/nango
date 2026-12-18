import { useMutation, useQuery } from '@tanstack/react-query';

import { APIError, apiFetch } from '../utils/api';
import { readSignupAcquisition } from '../utils/signupAcquisition';

import type { PostAgentSignupClaim, PostAgentSignupClaimGoogle, PostAgentSignupClaimInfo } from '@nangohq/types';

export type ClaimInfoResult = { found: true; info: PostAgentSignupClaimInfo['Success']['data'] } | { found: false };

export function useClaimInfo(claimToken: string | undefined) {
    return useQuery<ClaimInfoResult, APIError>({
        enabled: Boolean(claimToken),
        queryKey: ['agent-signup', 'claim-info', claimToken],
        queryFn: async () => {
            const res = await apiFetch('/api/v1/agent-signup/claim-info', {
                method: 'POST',
                body: JSON.stringify({ claim_token: claimToken })
            });
            if (res.status === 404) {
                return { found: false };
            }

            const json = (await res.json()) as PostAgentSignupClaimInfo['Reply'];
            if (!res.ok || 'error' in json) {
                throw new APIError({ res, json });
            }
            return { found: true, info: json.data };
        },
        staleTime: 0
    });
}

export type ClaimResult = { ok: true; data: PostAgentSignupClaim['Success']['data'] } | { ok: false; error: PostAgentSignupClaim['Errors']['error'] };

export function useClaimAgentSignup() {
    return useMutation<ClaimResult, APIError, Omit<PostAgentSignupClaim['Body'], 'acquisition'>>({
        mutationFn: async (body) => {
            const res = await apiFetch('/api/v1/agent-signup/claim', {
                method: 'POST',
                body: JSON.stringify({ ...body, acquisition: readSignupAcquisition() })
            });

            const json = (await res.json()) as PostAgentSignupClaim['Reply'];
            if (res.status === 400 && 'error' in json) {
                return { ok: false, error: json.error };
            }
            if (!res.ok || 'error' in json) {
                throw new APIError({ res, json });
            }
            return { ok: true, data: json.data };
        }
    });
}

export function useStartGoogleClaim() {
    return useMutation<string, APIError, { claimToken: string }>({
        mutationFn: async ({ claimToken }) => {
            const res = await apiFetch('/api/v1/agent-signup/claim/google', {
                method: 'POST',
                body: JSON.stringify({ claim_token: claimToken, acquisition: readSignupAcquisition() })
            });

            const json = (await res.json()) as PostAgentSignupClaimGoogle['Reply'];
            if (!res.ok || 'error' in json) {
                throw new APIError({ res, json });
            }
            return json.data.url;
        }
    });
}
