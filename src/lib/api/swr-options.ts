import type { SWRConfiguration } from "swr";

// The previous answer stays up while the next key loads, so the view doesn't blink.
export const KEEP_WHILE_LOADING: SWRConfiguration = { keepPreviousData: true };
