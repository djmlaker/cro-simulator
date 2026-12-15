import { eventId } from './events';
import type { EventChoice, StrategicEvent } from './events';

export const declineEvent = (event: StrategicEvent | null): { eventChoice?: EventChoice } =>
  event ? { eventChoice: { eventId: eventId(event.quarter, event.kind), optionId: 'decline' } } : {};
