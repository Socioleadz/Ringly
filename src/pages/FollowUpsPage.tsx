import React from 'react';
import { FollowUpsView } from '../components/HistoryFollowUpsAnalytics';
import type { BootstrapPayload } from '../lib/types';

export const FollowUpsPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <FollowUpsView {...props} />
);
