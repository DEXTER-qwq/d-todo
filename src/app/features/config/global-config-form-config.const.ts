import { APP_FEATURES_FORM_CFG } from './form-cfgs/app-features-form.const';
import { KEYBOARD_SETTINGS_FORM_CFG } from './form-cfgs/keyboard-form.const';
import { ConfigFormConfig, ConfigFormSection } from './global-config.model';
import { IMEX_FORM } from './form-cfgs/imex-form.const';
import { LANGUAGE_SELECTION_FORM_FORM } from './form-cfgs/language-selection-form.const';
import { IS_ELECTRON } from '../../app.constants';
import { IS_ANDROID_WEB_VIEW } from '../../util/is-android-web-view';
import { SHORT_SYNTAX_FORM_CFG } from './form-cfgs/short-syntax-form.const';
import { TASKS_SETTINGS_FORM_CFG } from './form-cfgs/tasks-settings-form.const';

const filterGlobalConfigForm = (cfg: ConfigFormSection<any>): boolean => {
  return (
    (IS_ELECTRON || !cfg.isElectronOnly) &&
    !(IS_ANDROID_WEB_VIEW && cfg.isHideForAndroidApp)
  );
};

// Tab: General - Theme (specified separately in html), App Features, Language,
// Keyboard. App Features leads so customizing the app is the first thing the
// default tab offers.
export const GLOBAL_GENERAL_FORM_CONFIG: ConfigFormConfig = [
  APP_FEATURES_FORM_CFG,
  LANGUAGE_SELECTION_FORM_FORM,
  KEYBOARD_SETTINGS_FORM_CFG,
].filter(filterGlobalConfigForm);

// Tab: Plugins
export const GLOBAL_PLUGINS_FORM_CONFIG: ConfigFormConfig = [].filter(
  filterGlobalConfigForm,
);

export const GLOBAL_IMEX_FORM_CONFIG: ConfigFormConfig = [
  // NOTE: the backup form is added dynamically due to async prop required
  IMEX_FORM,
].filter(filterGlobalConfigForm);

export const GLOBAL_TASKS_FORM_CONFIG: ConfigFormConfig = [
  TASKS_SETTINGS_FORM_CFG,
  SHORT_SYNTAX_FORM_CFG,
].filter(filterGlobalConfigForm);
