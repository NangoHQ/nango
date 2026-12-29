import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { LinkButton } from '@nangohq/design-system';

import type { MetricsFeature } from '../metrics';

export const SetupSection: React.FC<{ features: MetricsFeature[] }> = ({ features }) => {
    if (features.length === 0) {
        return null;
    }
    return (
        <section className="flex flex-col gap-3 pt-2" aria-labelledby="metrics-setup-heading">
            <h2 id="metrics-setup-heading" className="type-text-medium-sm text-text-strong">
                No activity in the last 14 days
            </h2>
            <div className="grid grid-cols-4 gap-3">
                {features.map((feature) => (
                    <div key={feature.key} className="flex flex-col items-start gap-1.5 rounded-ds-sm border border-dashed border-border-strong p-4">
                        <h3 className="type-text-medium-sm text-text-strong">{feature.title}</h3>
                        <p className="type-text-regular-sm text-text-secondary">{feature.setup.description}</p>
                        <div className="mt-auto">
                            <LinkButton asChild size="sm">
                                {feature.setup.external ? (
                                    <Link to={feature.setup.href} target="_blank" rel="noreferrer">
                                        {feature.setup.label} <ArrowUpRight />
                                    </Link>
                                ) : (
                                    <Link to={feature.setup.href}>
                                        {feature.setup.label} <ArrowRight />
                                    </Link>
                                )}
                            </LinkButton>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
};
