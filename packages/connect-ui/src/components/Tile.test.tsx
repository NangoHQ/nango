import { describe, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { IntegrationTile } from '@/components/Tile';
import { expectIconContrast, inBothThemes } from '@/test/contrast';

import type { TileStatus } from '@/components/Tile';

const statuses: TileStatus[] = ['connecting', 'success', 'error', 'warning'];

describe('IntegrationTile', () => {
    it('draws every status badge icon at 3:1 against its badge in light and dark mode', async () => {
        const { container } = await render(
            <div className="bg-surface-panel">
                {statuses.map((status) => (
                    <IntegrationTile key={status} logo="data:image/gif;base64,R0lGODlhAQABAAAAACw=" name={status} status={status} />
                ))}
            </div>
        );

        await inBothThemes((theme) => expectIconContrast([...container.querySelectorAll('svg')], `${theme} badge icons`));
    });
});
