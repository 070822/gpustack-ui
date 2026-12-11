import PluginExtraFields from '@/components/plugin-extra-fields';
import {
  applyFixedParameters,
  FixedParameter,
  fixedParametersFor,
  fixedParameterText,
  normalizeParameterRows,
  useConsoleRestrictions
} from '@/plugins/console-restrictions';
import { getDocumentationUrl } from '@/utils/documentation';
import { LockOutlined } from '@ant-design/icons';
import { AutoComplete, ListInput } from '@gpustack/core-ui';
import { useIntl } from '@umijs/max';
import { Form, Input, Tooltip } from 'antd';
import { createStyles } from 'antd-style';
import _ from 'lodash';
import { useMemo, useState } from 'react';
import { backendParamsHolderTips, getBackendParamsTips } from '../config';
import { useFormContext } from '../config/form-context';
import { FormData, PDMode } from '../config/types';
import BackendParameters, {
  backendOptionsMap
} from '../constants/backend-parameters';
import { getRouterParameterConfig } from '../constants/backend-parameters/router';
import {
  conflictingExternalLBParameters,
  hasConflictingExternalLB
} from '../constants/backend-parameters/vllm';
import {
  mergeImportedEnv,
  mergeImportedParameters
} from '../utils/merge-imported-parameters';

// ListInput owns adding, removing and pasting rows; each input owns its status.
const ParameterInput = ({
  data,
  handlers,
  options,
  placeholder,
  invalid
}: {
  data: { value: string };
  handlers: {
    onChange: (value: string) => void;
    onBlur?: (event: any) => void;
    onPaste?: (event: any) => void;
  };
  options: Global.HintOptions[];
  placeholder: string;
  invalid: boolean;
}) => {
  const [context, setContext] = useState('');
  const match = context.match(/[^=]+=[^=]*$/);
  const [key, value] = match ? match[0].split('=') : [];
  const hints = !context
    ? options
    : match
      ? (options.find((item) => item.label === key)?.opts || []).filter(
          (item) => String(item.label).includes(value)
        )
      : options.filter((item) => item.label.includes(context));
  const updateContext = (event: any) =>
    setContext(event.target.value.slice(0, event.target.selectionStart));
  return (
    <Form.Item noStyle validateStatus={invalid ? 'error' : ''}>
      <AutoComplete
        value={data.value}
        trim={false}
        placeholder={placeholder}
        options={hints}
        defaultActiveFirstOption
        onFocus={updateContext}
        onInput={(event: any) => {
          updateContext(event);
          handlers.onChange(event.target.value);
        }}
        onSelect={(selected: string) =>
          handlers.onChange(match ? `${key}=${selected}` : selected.trim())
        }
        onBlur={handlers.onBlur}
        onPaste={handlers.onPaste}
        style={{ flex: 1, minWidth: 0 }}
      />
    </Form.Item>
  );
};

const useStyles = createStyles(({ css }) => ({
  // A locked row keeps its place in the list but loses its remove button.
  locked: css`
    .list-item:has(.fixed-parameter) > .btn {
      display: none;
    }
  `
}));

// A row set by an administrator: shown in place, not editable.
const FixedParameterInput = ({ value }: { value: string }) => {
  const intl = useIntl();
  const tip = intl.formatMessage({
    id: 'models.form.backend_parameters.fixed'
  });
  return (
    <Input
      className="fixed-parameter"
      value={value}
      disabled
      suffix={
        <Tooltip title={tip}>
          <LockOutlined aria-label={tip} />
        </Tooltip>
      }
      style={{ flex: 1, minWidth: 0 }}
    />
  );
};

/**
 * The parameter list with the administrator's fixed parameters always in
 * it: they lead the list, replace any row setting the same flag or one of
 * its aliases, and cannot be edited or removed. Without fixed parameters it
 * is the plain list.
 */
const ParametersListInput = ({
  value,
  onChange,
  fixed,
  ...props
}: React.ComponentProps<typeof ListInput> & { fixed: FixedParameter[] }) => {
  const { styles } = useStyles();
  if (!fixed.length) {
    return <ListInput value={value} onChange={onChange} {...props} />;
  }
  const pinned = new Set(fixed.map(fixedParameterText));
  const renderItem = props.renderItem;
  return (
    <div className={styles.locked}>
      <ListInput
        {...props}
        value={applyFixedParameters(value, fixed)}
        onChange={(next) => onChange?.(applyFixedParameters(next, fixed))}
        renderItem={(data, handlers) =>
          pinned.has(String(data.value ?? '').trim()) ? (
            <FixedParameterInput value={data.value} />
          ) : (
            renderItem?.(data, handlers)
          )
        }
      />
    </div>
  );
};

interface BackendParametersListProps {
  /**
   * Renders the same field at a nested Form path (e.g. `['roles', 0]`).
   * Absent means the model-level path, byte-for-byte what it was.
   */
  namePrefix?: (string | number)[];
  /** Undefined selects engine hints; null identifies a router without a recipe. */
  router?: PDMode['router'];
}

const BackendParametersList: React.FC<BackendParametersListProps> = ({
  namePrefix,
  router
}) => {
  const intl = useIntl();
  const { onValuesChange, flatBackendOptions } = useFormContext();
  const restrictions = useConsoleRestrictions();
  const form = Form.useFormInstance();
  const path = (...field: (string | number)[]) =>
    namePrefix ? [...namePrefix, ...field] : field;
  // The engine is context here, not this section's own field: it only picks
  // which parameter catalog to offer. A role that overrides its parameters
  // without overriding its engine has no `backend` of its own, and it is the
  // model's engine it will actually run — so fall back to it, otherwise the
  // role's list would offer no suggestions at all. Without a prefix both
  // watches read the same field and the fallback is a no-op.
  const roleBackend = Form.useWatch(path('backend'), form);
  const modelBackend = Form.useWatch('backend', form);
  const backend = roleBackend ?? modelBackend;
  // Fixed parameters are engine parameters: a router's list is left alone.
  // Only the rules for the engine this list runs on apply.
  const fixedParameters =
    router === undefined
      ? fixedParametersFor(restrictions.fixedParameters, backend)
      : [];
  const parameters = Form.useWatch(path('backend_parameters'), form);
  const env = Form.useWatch('env', { form, preserve: true });
  const roles = Form.useWatch('roles', { form, preserve: true });
  const disaggregation = Form.useWatch('disaggregation', {
    form,
    preserve: true
  });
  const manualDP =
    !namePrefix &&
    !disaggregation &&
    !roles?.length &&
    ['1', 'true', 'yes', 'on'].includes(
      String(env?.GPUSTACK_MANUAL_DP ?? '')
        .trim()
        .toLowerCase()
    );
  const validateManagedLB =
    router === undefined && backend === backendOptionsMap.vllm && !manualDP;
  const conflicts = validateManagedLB
    ? conflictingExternalLBParameters(parameters)
    : [];

  const routerConfig = useMemo(
    () => (router === undefined ? undefined : getRouterParameterConfig(router)),
    [router]
  );

  const backendParamsTips = useMemo(() => {
    return routerConfig ?? getBackendParamsTips(backend);
  }, [backend, routerConfig]);
  const backendParamsLink =
    'documentationPath' in backendParamsTips
      ? getDocumentationUrl(backendParamsTips.documentationPath, intl.locale)
      : backendParamsTips.link;
  const holder =
    routerConfig?.holder ?? backendParamsHolderTips[backend]?.holder;

  const paramsConfig = useMemo(() => {
    if (routerConfig) {
      return routerConfig.options;
    }
    const builtIn = _.get(BackendParameters, backend, []) as Array<{
      label: string;
      value: string;
      opts?: { label: any; value: any }[];
    }>;
    const selected = flatBackendOptions?.find((o) => o.value === backend);
    const extra = (selected?.common_parameters || []).map((v) => ({
      label: v,
      value: v
    }));
    return _.uniqBy([...extra, ...builtIn], 'value');
  }, [backend, flatBackendOptions, routerConfig]);

  const handleBackendParametersOnBlur = () => {
    // Tidy the rows when the policy asks for it; one row may become several.
    if (restrictions.normalizeParameters) {
      const current = form.getFieldValue(path('backend_parameters')) || [];
      const tidy = normalizeParameterRows(current);
      const next = fixedParameters.length
        ? applyFixedParameters(tidy, fixedParameters)
        : tidy;
      if (!_.isEqual(next, current)) {
        form.setFieldValue(path('backend_parameters'), next);
        form
          .validateFields([path('backend_parameters')])
          .catch(() => undefined);
      }
    }
    onValuesChange?.({}, form.getFieldsValue());
  };

  const handleDeleteBackendParameters = (index: number) => {
    onValuesChange?.({}, form.getFieldsValue());
  };

  // A plugin may offer to read parameters and variables out of a pasted
  // launch command. They land in this section's own pair of fields: the
  // model's, or the role's when the list is rendered for a role.
  const handleImport = (imported: {
    parameters: string[];
    env: Record<string, string>;
  }) => {
    form.setFieldValue(
      path('backend_parameters'),
      mergeImportedParameters(
        form.getFieldValue(path('backend_parameters')),
        imported.parameters
      )
    );
    form.setFieldValue(
      path('env'),
      mergeImportedEnv(form.getFieldValue(path('env')), imported.env)
    );
    onValuesChange?.({}, form.getFieldsValue());
    form.validateFields([path('backend_parameters')]).catch(() => undefined);
  };

  return (
    <Form.Item<FormData>
      name={path('backend_parameters')}
      dependencies={['env', 'roles', 'disaggregation']}
      rules={[
        {
          validator: async (_, value) => {
            if (validateManagedLB && hasConflictingExternalLB(value))
              throw new Error(
                intl.formatMessage({ id: 'models.form.external.conflict' })
              );
          }
        }
      ]}
    >
      <ParametersListInput
        fixed={fixedParameters}
        trim={false}
        placeholder={
          holder
            ? intl.formatMessage({
                id: holder
              })
            : ''
        }
        btnText={intl.formatMessage({ id: 'common.button.addParams' })}
        label={intl.formatMessage({
          id: 'models.form.backend_parameters'
        })}
        labelExtra={
          <PluginExtraFields
            name="BackendParametersImport"
            context={{
              backend,
              parameters,
              env: form.getFieldValue(path('env'))
            }}
            onApply={handleImport}
          />
        }
        onBlur={handleBackendParametersOnBlur}
        onDelete={handleDeleteBackendParameters}
        options={paramsConfig}
        renderItem={(data, handlers) => (
          <ParameterInput
            data={data}
            handlers={handlers}
            options={paramsConfig}
            placeholder={holder ? intl.formatMessage({ id: holder }) : ''}
            invalid={conflicts.includes(data.value)}
          />
        )}
        description={
          backendParamsLink && (
            <span>
              <span
                style={{
                  marginLeft: backend === backendOptionsMap.ascendMindie ? 4 : 0
                }}
                dangerouslySetInnerHTML={{
                  __html: intl.formatMessage(
                    { id: 'models.form.backend_parameters.vllm.tips' },
                    {
                      backend: backendParamsTips.backend || '',
                      link: backendParamsLink
                    }
                  )
                }}
              />
            </span>
          )
        }
      />
    </Form.Item>
  );
};

export default BackendParametersList;
