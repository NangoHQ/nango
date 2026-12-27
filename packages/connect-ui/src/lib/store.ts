import { create } from 'zustand';

import type Nango from '@nangohq/frontend';
import type { ConnectSessionOutput, ConnectUISettings, GetPublicIntegration, GetPublicProvider, Theme } from '@nangohq/types';

interface State {
    sessionToken: string | null;
    provider: GetPublicProvider['Success']['data'] | null;
    integration: GetPublicIntegration['Success']['data'] | null;
    isDirty: boolean;
    isSingleIntegration: boolean;
    session: ConnectSessionOutput | null;
    nango: Nango | null;
    apiURL: string;
    detectClosedAuthWindow: boolean;
    isEmbedded: boolean;
    isAuthLink: boolean;
    isPreview: boolean;
    theme: Theme | null;
    settings: ConnectUISettings | null;
    setApiURL: (value: string) => void;
    setAuthLink: (value: boolean) => void;
    setDetectClosedAuthWindow: (value: boolean) => void;
    setIsEmbedded: (value: boolean) => void;
    setIsPreview: (value: boolean) => void;
    setTheme: (value: Theme) => void;
    setSettings: (value: ConnectUISettings) => void;
    setSessionToken: (value: string) => void;
    setSession: (value: ConnectSessionOutput) => void;
    setNango: (value: Nango) => void;
    setIsDirty: (value: boolean) => void;
    setIsSingleIntegration: (value: boolean) => void;
    set: (provider: GetPublicProvider['Success']['data'], integration: GetPublicIntegration['Success']['data']) => void;
    reset: () => void;
}

export const useGlobal = create<State>((set) => ({
    sessionToken: null,
    provider: null,
    integration: null,
    isDirty: false,
    isSingleIntegration: false,
    session: null,
    nango: null,
    apiURL: 'https://api.nango.dev',
    isEmbedded: false,
    // Not `false` like the others: an error screen can render before `Home` sets it.
    isAuthLink: typeof window !== 'undefined' && window.self === window.top,
    detectClosedAuthWindow: false,
    isPreview: false,
    theme: null,
    settings: null,
    setApiURL: (value) => set({ apiURL: value }),
    setAuthLink: (value) => set({ isAuthLink: value }),
    setIsEmbedded: (value) => set({ isEmbedded: value }),
    setDetectClosedAuthWindow: (value) => set({ detectClosedAuthWindow: value }),
    setIsPreview: (value) => set({ isPreview: value }),
    setTheme: (value) => set({ theme: value }),
    setSettings: (value) => set({ settings: value }),
    setSessionToken: (value) => set({ sessionToken: value }),
    setSession: (value) => set({ session: value }),
    setNango: (value) => set({ nango: value }),
    setIsDirty: (value) => set({ isDirty: value }),
    setIsSingleIntegration: (value) => set({ isSingleIntegration: value }),
    set: (provider, integration) => {
        set({ provider, integration });
    },
    reset: () => {
        set({ provider: null, integration: null });
    }
}));
