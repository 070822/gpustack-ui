import { userAtom } from '@/atoms/user';
import { clearAtomStorage } from '@/atoms/utils';
import { getIntl, history, RequestConfig } from '@umijs/max';
import { message } from 'antd';
import { DEFAULT_ENTER_PAGE } from './config/settings';
import ErrorMessageContent from './pages/_components/error-message-content';
import { logout } from './pages/login/apis';
import { getGPUStackPlugin } from './plugins';
import type { SignOutNotice } from './plugins/types';
import {
  extraRequestInterceptors,
  extraResponseInterceptors
} from './request.extensions';

//  these APIs do not via the GPUSTACK_API_BASE_URL
const NoBaseURLAPIs = ['/auth', '/v1', '/version', '/proxy', '/update'];

/**
 * Extracts a human-readable message from a FastAPI error `detail`.
 * Handles the string form and the array form (objects with `msg`, or plain
 * strings). For discriminated-union validation errors, Pydantic emits one
 * `literal_error` per non-matching schema (its `loc` ends with the
 * discriminator field, e.g. `type`); those are noise — skip them and prefer
 * the first entry about the actual field that failed.
 */
const getFastApiDetailMessage = (detail: unknown): string | undefined => {
  if (typeof detail === 'string') {
    return detail || undefined;
  }
  if (!Array.isArray(detail) || detail.length === 0) {
    return undefined;
  }
  if (detail.every((item) => typeof item === 'string')) {
    return (detail[0] as string) || undefined;
  }
  const relevant = detail.find(
    (item: any) =>
      Array.isArray(item?.loc) && item.loc[item.loc.length - 1] !== 'type'
  ) as any;
  return (relevant ?? detail[0])?.msg;
};

// Set while a plugin-requested sign-out runs: further refusals (and the 401s
// of requests still in flight) neither toast nor sign out again.
let signingOut = false;

const SIGN_OUT_SETTLE_MS = 3000;

const signOut = async (notice?: SignOutNotice) => {
  if (signingOut) {
    return;
  }
  signingOut = true;
  try {
    await logout();
  } finally {
    history.push(DEFAULT_ENTER_PAGE.login, { replace: true });
    if (notice) {
      message.warning({
        content:
          typeof notice === 'string'
            ? notice
            : getIntl().formatMessage({ id: notice.id }, notice.values),
        duration: 10
      });
    }
    setTimeout(() => {
      signingOut = false;
    }, SIGN_OUT_SETTLE_MS);
  }
};

// Whether a plugin handled a refused request itself.
const accessDeniedHandled = (error: any) => {
  try {
    return !!getGPUStackPlugin()?.login?.onAccessDenied?.(error, {
      signOut
    });
  } catch (err) {
    console.error('onAccessDenied plugin hook error:', err);
    return false;
  }
};

export const requestConfig: RequestConfig = {
  errorConfig: {
    errorThrower: (res: any) => {
      // to do something
    },
    errorHandler: (error: any, opts: any) => {
      const { message: errorMessage, response } = error;
      if (signingOut) {
        return;
      }
      if (response?.status === 403 && accessDeniedHandled(error)) {
        return;
      }
      // FastAPI validation errors arrive as `{ detail: [{ msg, ... }, ...] }`.
      // `config` is validated as a discriminated union across all provider
      // types, so the array also carries one `literal_error` per non-matching
      // provider `type`. Skip those and surface the first relevant entry as a
      // readable message instead of dumping the whole array.
      const detail = response?.data?.detail;
      const firstDetailMsg = getFastApiDetailMessage(detail);
      const errMsg =
        firstDetailMsg ||
        response?.data?.error?.message ||
        response?.data?.message ||
        errorMessage;

      if (!opts?.skipErrorHandler && response?.status) {
        message.error({
          content: <ErrorMessageContent errMsg={errMsg}></ErrorMessageContent>
        });
      }
      if (response?.status === 401) {
        clearAtomStorage(userAtom);

        history.push(DEFAULT_ENTER_PAGE.login, { replace: true });
      }
    }
  },
  requestInterceptors: [
    (url, options) => {
      if (NoBaseURLAPIs.some((api) => url.startsWith(api))) {
        options.baseURL = '';
        return { url, options };
      }
      return { url, options };
    },
    // Build-time tooling can plug additional interceptors via
    // `request.extensions.ts`. Default is an empty list.
    ...extraRequestInterceptors
  ],
  responseInterceptors: [
    (response) => {
      // to do something
      return response;
    },
    // Build-time tooling can plug additional response interceptors via
    // `request.extensions.ts`. Default is an empty list.
    ...extraResponseInterceptors
  ]
};
