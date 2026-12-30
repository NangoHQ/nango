import * as z from 'zod';

export const apiKeyExpiresAtSchema = z.iso.datetime().refine((value) => new Date(value).getTime() > Date.now(), { error: 'Must be in the future' });
