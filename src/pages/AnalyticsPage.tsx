import React from 'react';
import { AnalyticsView } from '../components/HistoryFollowUpsAnalytics';
import type { BootstrapPayload } from '../lib/types';

export const AnalyticsPage: React.FC<{ data: BootstrapPayload }> = ({ data }) => (
  <AnalyticsView data={data} />
);
