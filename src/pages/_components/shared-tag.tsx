import { TextAttribute } from '@gpustack/core-ui';
import { useIntl } from '@umijs/max';
import { Tooltip } from 'antd';

// Annotates the name of a cluster or node the current organization uses
// through its GPU allocations but does not own (see utils/shared-resource).
const SharedTag = () => {
  const intl = useIntl();
  return (
    <Tooltip title={intl.formatMessage({ id: 'common.tag.shared.tips' })}>
      <TextAttribute>
        {intl.formatMessage({ id: 'common.tag.shared' })}
      </TextAttribute>
    </Tooltip>
  );
};

export default SharedTag;
