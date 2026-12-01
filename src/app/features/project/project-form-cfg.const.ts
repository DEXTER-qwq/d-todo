import { ConfigFormSection } from '../config/global-config.model';
import { T } from '../../t.const';
import { Project } from './project.model';

export type CreateProjectFormModel = Project;

export const CREATE_PROJECT_BASIC_CONFIG_FORM_CONFIG: ConfigFormSection<CreateProjectFormModel> =
  {
    title: 'Project Settings',
    key: 'basic',
    help: `Very basic settings for your project.`,
    items: [
      {
        key: 'title',
        type: 'input',
        templateOptions: {
          required: true,
          label: T.F.PROJECT.FORM_BASIC.L_TITLE,
        },
      },
    ],
  };
