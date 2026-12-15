/**
 * Unit tests for pagination functions, specifically focusing on . notation in cursor pagination.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as paginate from './paginate.js';

import type { CursorPagination, HttpResponse, LinkPagination, UserProvidedProxyConfiguration } from '@nangohq/types';
import type { Mock } from 'vitest';

type ProxyFn = (config: UserProvidedProxyConfiguration) => Promise<HttpResponse<any>>;

function asHttpResponse(partial: Partial<HttpResponse<any>>): HttpResponse<any> {
    return {
        status: 200,
        headers: {},
        data: undefined,
        ...partial
    };
}

describe('paginate', () => {
    describe('cursor pagination', () => {
        let config: UserProvidedProxyConfiguration;
        let paginationConfig: CursorPagination;
        let proxy: Mock<ProxyFn>;

        beforeEach(() => {
            config = {
                endpoint: '/test',
                method: 'POST',
                providerConfigKey: 'test-provider-key'
            };

            paginationConfig = {
                type: 'cursor',
                cursor_name_in_request: 'pagination.starting_after',
                cursor_path_in_response: 'pages.next.starting_after',
                limit: 150,
                limit_name_in_request: 'pagination.per_page',
                response_path: 'data'
            };

            proxy = vi.fn<ProxyFn>().mockResolvedValue(
                asHttpResponse({
                    data: {
                        data: [{ id: 1 }],
                        pages: {
                            next: { starting_after: 'next-cursor' }
                        }
                    }
                })
            );
        });

        describe('dot notation handling', () => {
            it('should expand dot notation in body parameters', async () => {
                const generator = paginate.cursor(
                    config,
                    paginationConfig,
                    { 'pagination.per_page': 150 },
                    true, // passPaginationParamsInBody = true
                    proxy
                );

                await generator.next();

                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        data: {
                            pagination: {
                                per_page: 150
                            }
                        }
                    })
                );
            });

            it('should handle multiple levels of dot notation', async () => {
                const generator = paginate.cursor(
                    config,
                    paginationConfig,
                    {
                        'pagination.per_page': 150,
                        'pagination.cursor.value': 'test-cursor'
                    },
                    true,
                    proxy
                );

                await generator.next();

                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        data: {
                            pagination: {
                                per_page: 150,
                                cursor: {
                                    value: 'test-cursor'
                                }
                            }
                        }
                    })
                );
            });

            it('should not expand parameters when passing in query params', async () => {
                const generator = paginate.cursor(
                    config,
                    paginationConfig,
                    { 'pagination.per_page': 150 },
                    false, // passPaginationParamsInBody = false
                    proxy
                );

                await generator.next();

                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        params: {
                            'pagination.per_page': 150
                        }
                    })
                );
            });

            it('should handle mixed dot notation and regular keys', async () => {
                const generator = paginate.cursor(
                    config,
                    paginationConfig,
                    {
                        'pagination.per_page': 150,
                        obj_key: 'value',
                        'nested.key.with.dots': 'nested-value'
                    },
                    true,
                    proxy
                );

                await generator.next();

                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        data: {
                            pagination: {
                                per_page: 150
                            },
                            obj_key: 'value',
                            nested: {
                                key: {
                                    with: {
                                        dots: 'nested-value'
                                    }
                                }
                            }
                        }
                    })
                );
            });

            it('should handle updates to cursor with dot notation', async () => {
                proxy
                    .mockResolvedValueOnce(
                        asHttpResponse({
                            data: {
                                data: [{ id: 1 }],
                                pages: {
                                    next: { starting_after: 'next-cursor' }
                                }
                            }
                        })
                    )
                    .mockResolvedValueOnce(
                        asHttpResponse({
                            data: {
                                data: [{ id: 2 }],
                                pages: {
                                    next: null
                                }
                            }
                        })
                    );

                const generator = paginate.cursor(config, paginationConfig, { 'pagination.per_page': 150 }, true, proxy);
                await generator.next(); // First page
                await generator.next(); // Second page

                expect(proxy).toHaveBeenNthCalledWith(
                    2,
                    expect.objectContaining({
                        data: {
                            pagination: {
                                per_page: 150,
                                starting_after: 'next-cursor'
                            }
                        }
                    })
                );
            });
        });

        describe('response handling', () => {
            it('passes the same HTTP-only response to on_page', async () => {
                const response = asHttpResponse({
                    data: {
                        data: [{ id: 1 }],
                        pages: { next: null }
                    }
                });
                const onPage = vi.fn<NonNullable<CursorPagination['on_page']>>().mockResolvedValue(undefined);
                paginationConfig.on_page = onPage;
                proxy.mockResolvedValueOnce(response);

                const generator = paginate.cursor(config, paginationConfig, {}, true, proxy);
                expect((await generator.next()).value).toEqual([{ id: 1 }]);
                expect((await generator.next()).done).toBe(true);

                expect(onPage).toHaveBeenCalledExactlyOnceWith({ nextPageParam: undefined, response });
                expect(onPage.mock.calls[0]![0].response).toBe(response);
                expect(Object.keys(response).sort()).toEqual(['data', 'headers', 'status']);
            });

            it('should stop pagination when no next cursor', async () => {
                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        data: {
                            data: [{ id: 1 }],
                            pages: { next: null }
                        }
                    })
                );

                const generator = paginate.cursor(config, paginationConfig, { 'pagination.per_page': 150 }, true, proxy);

                const first = await generator.next();
                expect(first.value).toEqual([{ id: 1 }]);

                const second = await generator.next();
                expect(second.done).toBe(true);
            });
        });

        describe('error handling', () => {
            it('should handle undefined response data', async () => {
                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        data: {
                            pages: { next: null }
                        }
                    })
                );

                const generator = paginate.cursor(config, paginationConfig, { 'pagination.per_page': 150 }, true, proxy);

                const result = await generator.next();
                expect(result.done).toBe(true);
            });

            it('should handle invalid cursor values', async () => {
                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        data: {
                            data: [{ id: 1 }],
                            pages: {
                                next: { starting_after: '   ' } // Empty string with spaces
                            }
                        }
                    })
                );

                const generator = paginate.cursor(config, paginationConfig, { 'pagination.per_page': 150 }, true, proxy);

                const first = await generator.next();
                expect(first.value).toEqual([{ id: 1 }]);

                const second = await generator.next();
                expect(second.done).toBe(true);
            });
        });
    });

    describe('link pagination', () => {
        let config: UserProvidedProxyConfiguration;
        let paginationConfig: LinkPagination;
        let proxy: Mock<ProxyFn>;

        beforeEach(() => {
            config = {
                endpoint: '/test',
                method: 'GET',
                providerConfigKey: 'test-provider-key'
            };

            proxy = vi.fn<ProxyFn>();
        });

        describe('link pagination fallback logic', () => {
            it('should use header link when available', async () => {
                paginationConfig = {
                    type: 'link',
                    link_rel_in_response_header: 'next',
                    link_path_in_response_body: 'pagination.next_url',
                    response_path: 'data',
                    limit_name_in_request: 'limit'
                };

                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        headers: {
                            link: '<https://api.example.com/next>; rel="next"'
                        },
                        data: {
                            data: [{ id: 1 }],
                            pagination: {
                                next_url: 'https://api.example.com/next-body'
                            }
                        }
                    })
                );

                const generator = paginate.link(config, paginationConfig, {}, false, proxy);
                const firstPage = await generator.next();

                expect(firstPage.value).toEqual([{ id: 1 }]);
                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        endpoint: '/test'
                    })
                );
            });

            it('should fallback to body link when header link is undefined', async () => {
                paginationConfig = {
                    type: 'link',
                    link_rel_in_response_header: 'next',
                    link_path_in_response_body: 'pagination.next_url',
                    response_path: 'data',
                    limit_name_in_request: 'limit'
                };

                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        headers: {
                            link: undefined
                        },
                        data: {
                            data: [{ id: 1 }],
                            pagination: {
                                next_url: 'https://api.example.com/next-body'
                            }
                        }
                    })
                );

                const generator = paginate.link(config, paginationConfig, {}, false, proxy);
                const firstPage = await generator.next();

                expect(firstPage.value).toEqual([{ id: 1 }]);
                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        endpoint: '/test'
                    })
                );
            });

            it('should fallback to body link when header link is empty', async () => {
                paginationConfig = {
                    type: 'link',
                    link_rel_in_response_header: 'next',
                    link_path_in_response_body: 'pagination.next_url',
                    response_path: 'data',
                    limit_name_in_request: 'limit'
                };

                proxy.mockResolvedValueOnce(
                    asHttpResponse({
                        headers: {
                            link: ''
                        },
                        data: {
                            data: [{ id: 1 }],
                            pagination: {
                                next_url: 'https://api.example.com/next-body'
                            }
                        }
                    })
                );

                const generator = paginate.link(config, paginationConfig, {}, false, proxy);
                const firstPage = await generator.next();

                expect(firstPage.value).toEqual([{ id: 1 }]);
                expect(proxy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        endpoint: '/test'
                    })
                );
            });
        });
    });
});
