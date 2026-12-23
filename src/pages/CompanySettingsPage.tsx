import React from 'react';
import { CompanySettingsView } from '../components/CompanySettingsView';
import type { BootstrapPayload } from '../lib/types';

export const CompanySettingsPage: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = (props) => (
  <CompanySettingsView {...props} />
);
