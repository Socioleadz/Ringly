import React from 'react';
import { ComplianceView } from '../components/AdminViews';
import type { BootstrapPayload } from '../lib/types';

export const CompliancePage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <ComplianceView {...props} />
);
