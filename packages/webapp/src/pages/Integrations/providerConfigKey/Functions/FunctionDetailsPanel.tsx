import { ArrowUpRight, Play, Trash2, X } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';

import { CopyButton, IconButton, LinkButton } from '@nangohq/design-system';

import { Separator } from '@/components/ui/Separator';
import { FunctionCodeBlock } from '@/features/Functions/FunctionCodeBlock';
import { FunctionMetadataItem, FunctionMetadataList, FunctionPanel, FunctionPanelHeader, FunctionSchemaTabs } from '@/features/Functions/FunctionPanel';
import { FunctionScopesItem } from '@/features/Functions/FunctionScopesItem';
import { ToolMetaItems } from '@/features/Functions/ToolMetaItems';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { UPGRADE_PATH, useCustomCodeBlocked } from '@/hooks/useCustomCodeBlocked';
import { useDeleteIntegrationFunction } from '@/hooks/useIntegration';
import { useGetIntegrationFunctionCode, useGetTemplateFunctionCode } from '@/hooks/useIntegrationFunctions';
import { useToast } from '@/hooks/useToast';
import { useStore } from '@/store';
import { APIError } from '@/utils/api';
import { openPlaygroundWithContext, useCanRunFunctions } from '@/utils/playground';
import { openSupportChat } from '@/utils/support';
import { toFunctionDetails } from './functionDetails.utils';
import { FunctionSourceLabel } from './FunctionSourceLabel';

import type { DetailsFunction, FunctionDetails } from './functionDetails.utils';
import type { ApiIntegration } from '@nangohq/types';

const MIGRATE_FROM_ACTIONS_URL = 'https://nango.dev/docs/guides/platform/migrations/migrate-from-actions';

interface FunctionDetailsPanelProps {
    fn: DetailsFunction;
    integration: ApiIntegration;
    onClose: () => void;
}

export const FunctionDetailsPanel: React.FC<FunctionDetailsPanelProps> = ({ fn: rawFunction, integration, onClose }) => {
    const env = useStore((state) => state.env);
    const canOpenPlayground = useCanRunFunctions();
    const customCodeBlocked = useCustomCodeBlocked();
    const { toast } = useToast();
    const { confirm, DialogComponent } = useConfirmDialog();
    const fn = useMemo(
        () => toFunctionDetails(rawFunction, { env, integration: integration.unique_key, provider: integration.provider }),
        [rawFunction, env, integration.unique_key, integration.provider]
    );
    const { mutateAsync: deleteFunction, isPending: isDeleting } = useDeleteIntegrationFunction(env, integration.unique_key, fn.name, fn.delete?.type);
    const { inputSchema, outputSchemas, delete: deletion } = fn;

    const onDelete = useCallback(async () => {
        try {
            await deleteFunction();
            toast({ title: `Function "${fn.name}" has been deleted`, variant: 'success' });
            onClose();
        } catch (err) {
            const errorCode = err instanceof APIError ? (err.json as { error?: { code?: string } }).error?.code : undefined;
            toast({
                title: 'Failed to delete function',
                description: errorCode ? `Error code: ${errorCode}` : undefined,
                variant: 'error'
            });
        }
    }, [deleteFunction, fn.name, onClose, toast]);

    const { source, pullCommand } = fn;
    const isOwn = source === 'repo' || source === 'standalone';

    return (
        <FunctionPanel>
            <FunctionPanelHeader
                name={fn.name}
                description={fn.description}
                actions={
                    <>
                        {canOpenPlayground && (
                            <LinkButton
                                size="sm"
                                disabled={!fn.runType}
                                onClick={() => {
                                    if (!fn.runType) return;
                                    openPlaygroundWithContext({
                                        source: 'function',
                                        integration: integration.unique_key,
                                        functionName: fn.name,
                                        functionType: fn.runType
                                    });
                                }}
                            >
                                <Play />
                                Test run
                            </LinkButton>
                        )}
                        {canOpenPlayground && deletion && <Separator orientation="vertical" />}
                        {deletion && (
                            <LinkButton
                                tone="neutral-danger"
                                size="sm"
                                loading={isDeleting}
                                onClick={() =>
                                    void confirm({
                                        title: 'Delete function?',
                                        description: deletion.description,
                                        confirmButtonText: 'Delete function',
                                        confirmVariant: 'danger',
                                        onConfirm: onDelete
                                    })
                                }
                            >
                                <Trash2 />
                                Delete
                            </LinkButton>
                        )}
                        {(canOpenPlayground || deletion) && <Separator orientation="vertical" />}
                        <IconButton variant="ghost" size="sm" label="Close" onClick={onClose}>
                            <X />
                        </IconButton>
                    </>
                }
            />

            <div className="pb-6">
                <FunctionMetadataList>
                    <FunctionMetadataItem label="Source">
                        <FunctionSourceLabel source={source} />
                    </FunctionMetadataItem>
                    {fn.implementation === 'action' && isOwn && (
                        <FunctionMetadataItem label="Type">
                            <div className="flex items-center gap-2">
                                <span className="type-label-sm text-text-default">
                                    Action <span className="text-text-secondary">(deprecated)</span>
                                </span>
                                <LinkButton asChild size="sm">
                                    <a href={MIGRATE_FROM_ACTIONS_URL} target="_blank" rel="noreferrer">
                                        Migrate to a tool <ArrowUpRight />
                                    </a>
                                </LinkButton>
                            </div>
                        </FunctionMetadataItem>
                    )}
                    {fn.frequency && <FunctionMetadataItem label="Frequency">{fn.frequency}</FunctionMetadataItem>}
                    <FunctionScopesItem scopes={fn.scopes} match={fn.scopesMatch} />
                    {fn.toolMeta && <ToolMetaItems meta={fn.toolMeta} />}
                </FunctionMetadataList>

                <div className="border-b-[0.5px] border-border-default p-3">
                    <div className="flex flex-col gap-1 bg-surface-panel-muted p-3">
                        <div className="flex min-h-4.5 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <span className="type-text-medium-xs text-text-default">Customize this function</span>
                            {(source === 'catalog' || source === 'tools-catalog' || source === 'template') && (
                                <LinkButton asChild size="sm">
                                    <a href="https://nango.dev/docs/guides/platform/functions/functions-guide#guide" target="_blank" rel="noreferrer">
                                        Learn about custom functions <ArrowUpRight />
                                    </a>
                                </LinkButton>
                            )}
                        </div>
                        <div className="flex items-center gap-2 rounded-ds-lg bg-surface-panel px-3 py-2.5">
                            <span className="min-w-0 flex-1 type-code-medium-xs text-text-secondary">{pullCommand}</span>
                            <CopyButton size="sm" inline value={pullCommand} />
                        </div>
                        {customCodeBlocked && (
                            <p className="pt-1 type-text-regular-xs text-text-secondary">
                                You can pull this code, but deploying your own version isn&apos;t enabled on your account.
                                <br />
                                <LinkButton asChild size="sm">
                                    <Link to={UPGRADE_PATH}>Upgrade</Link>
                                </LinkButton>{' '}
                                or{' '}
                                <LinkButton size="sm" onClick={openSupportChat}>
                                    contact us
                                </LinkButton>{' '}
                                to get access.
                            </p>
                        )}
                    </div>
                </div>

                <FunctionSchemaTabs
                    inputSchema={inputSchema}
                    outputSchemas={outputSchemas}
                    extraTabs={[{ value: 'code', label: 'Code', content: <FunctionCode fn={fn} integration={integration} /> }]}
                />
            </div>
            {DialogComponent}
        </FunctionPanel>
    );
};

const FunctionCode: React.FC<{ fn: FunctionDetails; integration: ApiIntegration }> = ({ fn, integration }) => {
    const env = useStore((state) => state.env);
    const codeSource = fn.code;
    const isDeployedCode = codeSource.kind === 'deployed';
    const {
        data: codeData,
        isPending: deployedCodePending,
        error: deployedCodeError
    } = useGetIntegrationFunctionCode({
        env,
        providerConfigKey: integration.unique_key,
        name: fn.name,
        type: isDeployedCode ? codeSource.type : undefined,
        enabled: isDeployedCode
    });
    const {
        data: templateCode,
        isPending: templateCodePending,
        error: templateCodeError
    } = useGetTemplateFunctionCode({
        env,
        provider: integration.provider,
        name: fn.name,
        type: isDeployedCode ? undefined : codeSource.type,
        enabled: !isDeployedCode
    });
    const codePending = isDeployedCode ? deployedCodePending : templateCodePending;
    const codeError = isDeployedCode ? deployedCodeError : templateCodeError;
    const code = isDeployedCode ? codeData?.code : templateCode?.code;

    return <FunctionCodeBlock name={fn.name} code={code} pending={codePending} failed={Boolean(codeError)} />;
};
