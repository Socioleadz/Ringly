import React from 'react';
import { HistoryView } from '../components/HistoryFollowUpsAnalytics';
import type { BootstrapPayload } from '../lib/types';

export const CallHistoryPage: React.FC<{ data: BootstrapPayload }> = ({ data }) => (
  <HistoryView data={data} />
);
