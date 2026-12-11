import {
  hasModelPathAllowList,
  isModelPathAllowed,
  normalizeModelPath,
  singleAllowedModelPath,
  useConsoleRestrictions
} from '@/plugins/console-restrictions';
import {
  Input as CInput,
  Select as SealSelect,
  TooltipList,
  useAppUtils
} from '@gpustack/core-ui';
import { useIntl } from '@umijs/max';
import { Form } from 'antd';
import _ from 'lodash';
import React, { useEffect, useRef } from 'react';
import { DeployFormKeyMap, localPathTipsList, modelSourceMap } from '../config';
import { useFormContext } from '../config/form-context';
import { FormData } from '../config/types';
import { backendOptionsMap } from '../constants/backend-parameters';
import useCheckBackend from '../hooks/use-check-backend';

const LocalPathForm: React.FC = () => {
  const { checkOnlyAscendNPU } = useCheckBackend();
  const form = Form.useFormInstance();
  const source = Form.useWatch('source', form);
  const {
    formKey,
    gpuOptions,
    flatBackendOptions,
    onValuesChange,
    onBackendChange
  } = useFormContext();
  const { getRuleMessage } = useAppUtils();
  const intl = useIntl();
  const localPathCache = useRef<string>(form.getFieldValue('local_path') || '');
  const restrictions = useConsoleRestrictions();
  // With a model path allow-list the path is picked from it, not typed.
  const pathAllowList = hasModelPathAllowList(restrictions);
  const pinnedPath = singleAllowedModelPath(restrictions);
  const isLocalSource =
    source === modelSourceMap.local_path_value &&
    formKey !== DeployFormKeyMap.CATALOG;

  // A single allowed path is the only possible value, so it is filled in as
  // soon as the local path source is shown, through the same values-change
  // flow a picked path goes through. With several allowed paths, a stored
  // one outside them (an existing deployment edited or copied after the list
  // changed) is cleared, so the required rule asks for an allowed one
  // instead of submitting it.
  useEffect(() => {
    if (!isLocalSource || !pathAllowList) {
      return;
    }
    const current = form.getFieldValue('local_path');
    if (!pinnedPath) {
      if (current && !isModelPathAllowed(restrictions, current)) {
        form.setFieldValue('local_path', null);
      }
      return;
    }
    if (normalizeModelPath(current) === normalizeModelPath(pinnedPath)) {
      return;
    }
    form.setFieldValue('local_path', pinnedPath);
    onValuesChange?.({ local_path: pinnedPath }, form.getFieldsValue());
  }, [isLocalSource, pinnedPath, restrictions.allowedModelPaths?.join('\n')]);

  if (!isLocalSource) {
    return null;
  }

  const handleOnBlur = (e: any) => {
    const value = e.target.value;
    onValuesChange?.({ local_path: value }, form.getFieldsValue());
  };

  const handleLocalPathBlur = async (e: any) => {
    const value = e.target.value;
    if (value === localPathCache.current || !value) {
      return;
    }
    const isEndwithGGUF = _.endsWith(value, '.gguf');
    const isBlobFile = value.split('/').pop().includes('sha256');
    let backend = form.getFieldValue('backend');
    const oldBackend = backend;

    if (isEndwithGGUF || isBlobFile) {
      backend = backendOptionsMap.llamaBox;
    } else if (
      !isEndwithGGUF &&
      !isBlobFile &&
      backend === backendOptionsMap.llamaBox
    ) {
      backend = checkOnlyAscendNPU(gpuOptions || [])
        ? backendOptionsMap.ascendMindie
        : backendOptionsMap.vllm;
    }
    form.setFieldValue('backend', backend);

    await new Promise((resolve) => {
      setTimeout(() => {
        resolve(true);
      }, 0);
    });

    if (oldBackend !== backend) {
      const option = flatBackendOptions.find((item) => item.value === backend);
      onBackendChange?.(backend, option);
    } else {
      onValuesChange?.({ local_path: value }, form.getFieldsValue());
    }
  };

  const handleAllowedPathChange = (value: string) => {
    onValuesChange?.({ local_path: value }, form.getFieldsValue());
  };

  const handleOnFocus = () => {
    localPathCache.current = form.getFieldValue('local_path');
  };

  return (
    <>
      <Form.Item<FormData>
        name="local_path"
        key="local_path"
        rules={[
          {
            required: true,
            message: getRuleMessage(
              pathAllowList ? 'select' : 'input',
              'models.form.filePath'
            )
          }
        ]}
      >
        {pathAllowList ? (
          <SealSelect
            required
            showSearch
            disabled={!!pinnedPath}
            onChange={handleAllowedPathChange}
            label={intl.formatMessage({ id: 'models.form.filePath' })}
            description={<TooltipList list={localPathTipsList}></TooltipList>}
            options={restrictions.allowedModelPaths!.map((item) => ({
              label: item,
              value: item
            }))}
          ></SealSelect>
        ) : (
          <CInput.Input
            allowClear
            required
            onFocus={handleOnFocus}
            onBlur={handleOnBlur}
            label={intl.formatMessage({ id: 'models.form.filePath' })}
            description={<TooltipList list={localPathTipsList}></TooltipList>}
          ></CInput.Input>
        )}
      </Form.Item>
    </>
  );
};

export default LocalPathForm;
