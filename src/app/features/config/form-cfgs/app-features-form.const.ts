import { AppFeaturesConfig, ConfigFormSection } from '../global-config.model';
import { T } from '../../../t.const';

export const APP_FEATURES_FORM_CFG: ConfigFormSection<AppFeaturesConfig> = {
  title: T.GCF.APP_FEATURES.TITLE,
  key: 'appFeatures',
  help: T.GCF.APP_FEATURES.HELP,
  items: [
    {
      key: 'isPlannerEnabled',
      type: 'slide-toggle',
      templateOptions: {
        label: T.GCF.APP_FEATURES.PLANNER,
        description: T.GCF.APP_FEATURES.PLANNER_HINT,
        icon: 'edit_calendar',
      },
    },
    {
      key: 'isHabitsEnabled',
      type: 'slide-toggle',
      templateOptions: {
        label: T.GCF.APP_FEATURES.HABITS,
        description: T.GCF.APP_FEATURES.HABITS_HINT,
        icon: 'heart_check',
      },
    },
    {
      key: 'isSyncIconEnabled',
      type: 'slide-toggle',
      templateOptions: {
        label: T.GCF.APP_FEATURES.SYNC_BUTTON,
        description: T.GCF.APP_FEATURES.SYNC_BUTTON_HINT,
        icon: 'sync',
      },
    },
  ],
};
