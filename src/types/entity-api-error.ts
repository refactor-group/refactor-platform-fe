import { AxiosError, AxiosResponse } from "axios";
import axios from "axios";
import { None, Some, type Option } from "@/types/option";

/**
 * Enhanced error type for Entity API operations that preserves axios error information
 * while providing a more user-friendly interface for error handling.
 */
export class EntityApiError extends Error {
  public readonly method: string;
  public readonly url: string;
  public readonly status?: number;
  public readonly statusText?: string;
  public readonly response?: AxiosResponse;
  public readonly request?: any;
  public readonly data?: any;
  public readonly originalError: AxiosError | Error;

  constructor(
    method: string,
    url: string,
    originalError: AxiosError | Error,
    message?: string
  ) {
    // Create a descriptive error message
    const errorMessage =
      message || EntityApiError.createErrorMessage(method, url, originalError);
    super(errorMessage);

    this.name = "EntityApiError";
    this.method = method.toUpperCase();
    this.url = url;
    this.originalError = originalError;

    // Extract axios-specific properties if available
    if (
      originalError &&
      "isAxiosError" in originalError &&
      originalError.isAxiosError
    ) {
      const axiosError = originalError as AxiosError;
      this.status = axiosError.response?.status;
      this.statusText = axiosError.response?.statusText;
      this.response = axiosError.response;
      this.request = axiosError.request;
      this.data = axiosError.response?.data;
    }
  }

  /**
   * Creates a user-friendly error message from the original error
   */
  private static createErrorMessage(
    method: string,
    url: string,
    error: AxiosError | Error
  ): string {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const statusText = error.response?.statusText;
      const serverMessage = error.response?.data?.message;

      if (serverMessage) {
        return `${method.toUpperCase()} ${url} failed: ${serverMessage}`;
      } else if (status && statusText) {
        return `${method.toUpperCase()} ${url} failed: ${status} ${statusText}`;
      } else {
        return `${method.toUpperCase()} ${url} failed: ${error.message}`;
      }
    } else {
      return `${method.toUpperCase()} ${url} failed: ${error.message}`;
    }
  }

  /**
   * Type guard to check if an unknown error is an EntityApiError
   */
  public static isEntityApiError(error: unknown): error is EntityApiError {
    return error instanceof EntityApiError;
  }

  /**
   * Coerces an arbitrary thrown value into an EntityApiError. Passes through
   * values that are already EntityApiError, wraps Error instances directly,
   * and stringifies anything else into an Error first.
   */
  public static from(
    method: string,
    url: string,
    error: unknown
  ): EntityApiError {
    if (error instanceof EntityApiError) {
      return error;
    }
    return new EntityApiError(
      method,
      url,
      error instanceof Error ? error : new Error(String(error))
    );
  }

  /**
   * Returns true if this error represents a client error (4xx status codes)
   */
  public isClientError(): boolean {
    return this.status !== undefined && this.status >= 400 && this.status < 500;
  }

  /**
   * Returns true if this error represents a server error (5xx status codes)
   */
  public isServerError(): boolean {
    return this.status !== undefined && this.status >= 500;
  }

  /**
   * Returns true if this error represents a network error (no response received)
   */
  public isNetworkError(): boolean {
    return this.status === undefined && "isAxiosError" in this.originalError;
  }

  /**
   * Returns true if this error represents a service unavailable error (503)
   */
  public isServiceUnavailable(): boolean {
    return this.status === 503;
  }

  /**
   * Returns true if this error represents a forbidden error (403): the user is
   * authenticated but lacks permission for the resource. Distinct from 401,
   * which the session guard handles by logging the user out.
   */
  public isForbidden(): boolean {
    return this.status === 403;
  }

  /**
   * Returns true if this error represents a not found error (404)
   */
  public isNotFound(): boolean {
    return this.status === 404;
  }
}

/**
 * Default user-facing message for a 403 Forbidden response. Use for permission
 * failures where the user is authenticated but not allowed to perform the action.
 */
export const PERMISSION_DENIED_MESSAGE =
  "You don't have permission to do that";

/**
 * User-facing message for a 403 on a read/view. Keeps the shared prefix and
 * punctuation in one place while letting each call site name the resource, e.g.
 * `viewPermissionDeniedMessage("these actions")`.
 */
export const viewPermissionDeniedMessage = (resource: string): string =>
  `You don't have permission to view ${resource}.`;

/**
 * Type-safe check for a 403 Forbidden error from an arbitrary thrown value.
 * Convenience for call sites that don't already narrow to EntityApiError.
 */
export function isForbiddenError(error: unknown): error is EntityApiError {
  return error instanceof EntityApiError && error.isForbidden();
}

/** Type-safe check for a 404 Not Found error from an arbitrary thrown value. */
export function isNotFoundError(error: unknown): error is EntityApiError {
  return error instanceof EntityApiError && error.isNotFound();
}

/**
 * Extracts the HTTP status from an arbitrary thrown value. Reads
 * {@link EntityApiError.status} first, then falls back to the raw axios
 * `response.status` for call sites whose fetcher doesn't wrap its errors.
 * `None` for network errors, aborts, and anything non-HTTP.
 */
export function httpStatusOf(error: unknown): Option<number> {
  if (error instanceof EntityApiError) {
    return error.status === undefined ? None : Some(error.status);
  }
  const status = (error as { response?: { status?: unknown } })?.response
    ?.status;
  return typeof status === "number" ? Some(status) : None;
}

/** The response body from either error shape: {@link EntityApiError} or a raw axios error. */
export function responseBodyOf(error: unknown): unknown {
  if (error instanceof EntityApiError) return error.data;
  return (error as { response?: { data?: unknown } })?.response?.data;
}

function errorDetailsOf(error: unknown): Option<Record<string, unknown>> {
  const details = (responseBodyOf(error) as { details?: unknown } | undefined)?.details;
  return typeof details === "object" && details !== null
    ? Some(details as Record<string, unknown>)
    : None;
}

/** An error body's `details.reason`, whatever its status. */
function errorReasonOf(error: unknown): Option<string> {
  const details = errorDetailsOf(error);
  return details.some && typeof details.val.reason === "string" ? Some(details.val.reason) : None;
}

/** An error body's `details.reason`, when it's one of an enum's values. */
export function knownReasonOf<T extends string>(error: unknown, reasons: Record<string, T>): Option<T> {
  const reason = errorReasonOf(error);
  const known = Object.values(reasons).find((r) => reason.some && r === reason.val);
  return known === undefined ? None : Some(known);
}

/** A 409's `details` object, which carries the backend's structured refusal. */
export function conflictDetailsOf(error: unknown): Option<Record<string, unknown>> {
  const status = httpStatusOf(error);
  return status.some && status.val === 409 ? errorDetailsOf(error) : None;
}

/** A 409's `details.reason`: which refusal the backend made. */
export function conflictReasonOf(error: unknown): Option<string> {
  return conflictDetailsOf(error).some ? errorReasonOf(error) : None;
}

/** Whether a 409's `details.reason` is `reason`. */
export function hasConflictReason(error: unknown, reason: string): boolean {
  const found = conflictReasonOf(error);
  return found.some && found.val === reason;
}
