import crypto from 'crypto';

import * as z from 'zod';

import { pbkdf2 } from '@nangohq/shared';
import { PBKDF2_ITERATIONS } from '@nangohq/utils';

export const passwordSchema = z
    .string()
    .min(12)
    .max(64)
    .refine((value) => {
        return value.match(/[A-Z]+/) && value.match(/[0-9]/) && value.match(/[^a-zA-Z0-9]/);
    }, 'Password should be least 12 characters with uppercase, a number and a special character');

export async function hashPassword(password: string): Promise<{ hashedPassword: string; salt: string }> {
    const salt = crypto.randomBytes(16).toString('base64');
    const hashedPassword = (await pbkdf2(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')).toString('base64');
    return { hashedPassword, salt };
}
