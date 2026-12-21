import { skipToken, useQuery } from '@tanstack/react-query';

import { Skeleton } from '@/components/ui/Skeleton';
import { useProvider } from '@/hooks/useProvider';
import { providersQueryKey } from '@/hooks/useProviders';
import { useStore } from '@/store';

import type { GetProviders } from '@nangohq/types';

export const ProviderBreadcrumb: React.FC<{ provider: string }> = ({ provider }) => {
    const env = useStore((state) => state.env);
    const { data, isPending } = useProvider(env, provider);
    // Not useProviders: a direct visit must not fetch the whole provider list for one name.
    const { data: list } = useQuery<GetProviders['Success']>({ queryKey: providersQueryKey(env), queryFn: skipToken });

    if (data) {
        return data.data.displayName;
    }

    const listed = list?.data.find((item) => item.name === provider);
    if (listed) {
        return listed.displayName;
    }

    if (isPending) {
        return <Skeleton className="inline-block w-16 align-middle" />;
    }

    return provider;
};
