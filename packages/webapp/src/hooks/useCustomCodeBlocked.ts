import { useMeta } from './useMeta';

export const CUSTOM_CODE_BLOCKED_MESSAGE =
    "Custom functions aren't enabled on your account. Upgrade to a paid plan or contact us to get access. Catalog templates still work.";

export const UPGRADE_PATH = '/team/billing#plans';

export function useCustomCodeBlocked(): boolean {
    const { data: meta } = useMeta();
    return meta?.data.customCode === 'not_available';
}
