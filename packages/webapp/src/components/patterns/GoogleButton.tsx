import { GoogleLogo } from '@/assets/GoogleLogo';
import { apiFetch } from '../../utils/api';
import { readSignupAcquisition } from '../../utils/signupAcquisition';

import type { PostManagedSignup } from '@nangohq/types';

interface Props {
    text: string;
    setServerErrorMessage: (message: string) => void;
    invitedAccountID?: number;
    token?: string;
    returnTo?: string;
}

export default function GoogleButton({ text, setServerErrorMessage, token, returnTo }: Props) {
    const googleLogin = async () => {
        const res = await apiFetch(`/api/v1/account/managed/signup`, {
            method: 'POST',
            body: JSON.stringify({
                provider: 'GoogleOAuth',
                token,
                returnTo: token ? undefined : returnTo,
                acquisition: readSignupAcquisition()
            })
        });

        if (res.status === 200) {
            const data = (await res.json()) as PostManagedSignup['Success'];
            const { url } = data.data;
            window.location.href = url;
        } else if (res != null) {
            const error = ((await res.json()) as PostManagedSignup['Errors']).error;
            setServerErrorMessage(error.code);
        }
    };
    return (
        <button
            onClick={googleLogin}
            type="button"
            className="flex items-center justify-center gap-2.5 h-9 px-3 bg-surface-panel text-text-strong font-roboto font-medium text-sm rounded w-full border border-border-muted"
        >
            <GoogleLogo className="inline w-[18px]" />
            <span className="ml-4">{text}</span>
        </button>
    );
}
