import { userService } from '@nangohq/shared';

import { isDisposableEmail } from './disposableEmail.js';

type NewUserEmailError =
    | { error: { code: 'disposable_email'; message: string } }
    | { error: { code: 'email_not_verified'; message: string } }
    | { error: { code: 'user_already_exists'; message: string } };

export async function getNewUserEmailError(email: string, { rejectDisposable }: { rejectDisposable: boolean }): Promise<NewUserEmailError | null> {
    // Before the user lookup, so an unverified disposable signup can't get a fresh verification email.
    if (rejectDisposable && isDisposableEmail(email)) {
        return { error: { code: 'disposable_email', message: 'Please sign up with a permanent email address.' } };
    }

    const existingUser = await userService.getUserByEmail(email);
    if (!existingUser) {
        return null;
    }
    if (!existingUser.email_verified) {
        return { error: { code: 'email_not_verified', message: 'A user already exists with this email address but the address is not verified.' } };
    }
    return { error: { code: 'user_already_exists', message: 'User with this email already exists' } };
}
