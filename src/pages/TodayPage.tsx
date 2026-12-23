import React from 'react';
import { TodayView } from '../components/TodayView';
import type { AppRoute, BootstrapPayload, Contact } from '../lib/types';

interface TodayPageProps {
  data: BootstrapPayload;
  onNavigate: (r: AppRoute) => void;
  onStartCallingContact: (c: Contact) => void;
  onCompleteFollowUp: (id: string) => void;
}

export const TodayPage: React.FC<TodayPageProps> = (props) => <TodayView {...props} />;
