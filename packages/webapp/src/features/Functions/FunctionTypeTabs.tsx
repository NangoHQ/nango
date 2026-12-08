import * as TabsPrimitive from '@radix-ui/react-tabs';

import { cn } from '@/utils/utils';

export interface FunctionTypeTab<T extends string> {
    value: T;
    label: string;
    count: number | undefined;
}

interface FunctionTypeTabsProps<T extends string> {
    tabs: FunctionTypeTab<T>[];
    value: T;
    onChange: (value: T) => void;
    children: React.ReactNode;
}

export function FunctionTypeTabs<T extends string>({ tabs, value, onChange, children }: FunctionTypeTabsProps<T>) {
    return (
        <TabsPrimitive.Root
            value={value}
            onValueChange={(next) => {
                const tab = tabs.find((t) => t.value === next);
                if (tab) {
                    onChange(tab.value);
                }
            }}
            className="flex min-h-0 w-full flex-1 flex-col gap-3"
        >
            <TabsPrimitive.List aria-label="Function type" className="flex items-center gap-1">
                {tabs.map((tab) => {
                    const empty = tab.count === 0;
                    return (
                        <TabsPrimitive.Trigger
                            key={tab.value}
                            value={tab.value}
                            disabled={empty}
                            className={cn(
                                'flex h-6 items-center gap-1.5 rounded-ds-sm px-2 type-text-medium-sm transition-colors focus-default',
                                empty && 'cursor-not-allowed text-text-disabled',
                                !empty &&
                                    'cursor-pointer text-text-default hover:bg-state-hover data-[state=active]:bg-status-info-bg data-[state=active]:text-status-info-text data-[state=active]:hover:bg-status-info-bg'
                            )}
                        >
                            {tab.label}
                            {tab.count != null && <span className="type-code-regular-xs">{tab.count}</span>}
                        </TabsPrimitive.Trigger>
                    );
                })}
            </TabsPrimitive.List>
            <TabsPrimitive.Content value={value} tabIndex={-1} className="flex min-h-0 flex-1 flex-col gap-3 focus:outline-none">
                {children}
            </TabsPrimitive.Content>
        </TabsPrimitive.Root>
    );
}
