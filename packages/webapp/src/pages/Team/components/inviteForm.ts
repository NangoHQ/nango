import { z } from 'zod';

import { isEnvironmentRole } from '@nangohq/authz';

import type { Role } from '@nangohq/types';

export const INVITE_PREFILL_PARAM = 'invite_email';

const roleValues = [
    'administrator',
    'production_support',
    'development_full_access',
    'environment_admin',
    'environment_reader',
    'environment_viewer'
] as const satisfies readonly Role[];

export const inviteRowSchema = z.object({
    // max(255) mirrors the invite endpoint, so an over-long address fails here instead of as a 400.
    email: z.string().max(255).email('Please enter a valid email address'),
    role: z.enum(roleValues),
    // Required for environment roles, ignored for the others: a group, or specific environments. max(100) mirrors the invite endpoint.
    environments: z.union([z.enum(['all', 'production', 'non-production']), z.array(z.number().int().positive()).max(100)])
});

export const inviteSchema = z.object({ invites: z.array(inviteRowSchema).min(1) }).superRefine(({ invites }, ctx) => {
    // Reject duplicate emails (case-insensitive) so one address isn't invited twice / raced across role requests.
    const seen = new Set<string>();
    invites.forEach((row, index) => {
        if (isEnvironmentRole(row.role) && Array.isArray(row.environments) && row.environments.length === 0) {
            ctx.addIssue({ code: 'custom', message: 'Select at least one environment', path: ['invites', index, 'environments'] });
        }
        const email = row.email.trim().toLowerCase();
        if (!email) {
            return; // empty rows are handled by the per-row email() check
        }
        if (seen.has(email)) {
            ctx.addIssue({ code: 'custom', message: 'This email is already in the list', path: ['invites', index, 'email'] });
        } else {
            seen.add(email);
        }
    });
});

export type InviteFormData = z.infer<typeof inviteSchema>;

export const emptyRow = (): InviteFormData['invites'][number] => ({ email: '', role: 'administrator', environments: [] });

// The email comes from a link in a notification email, so treat it as untrusted. The form uses
// mode: 'onTouched', so an invalid value would sit there looking fine and only fail on submit.
// Validating against the row schema keeps the rules (format, length) in one place.
export function parseInvitePrefillEmail(raw: string | null): string {
    const trimmed = raw?.trim() ?? '';
    return trimmed && inviteRowSchema.shape.email.safeParse(trimmed).success ? trimmed : '';
}
