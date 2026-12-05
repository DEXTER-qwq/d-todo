import { app } from 'electron';

export const setDueTaskBadge = (count: number): void => {
  app.setBadgeCount(count);
};
