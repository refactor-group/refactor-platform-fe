import { None, Some, type Option } from "@/types/option"
import { isPasswordResetValidationError } from "@/types/password-reset"

const MIN_LENGTH = 12
const MAX_LENGTH = 128

/** Mirrors the backend password policy: 12 to 128 characters, no complexity rules. */
export function newPasswordError(password: string): Option<string> {
    const length = [...password].length
    if (!password.trim()) return Some("Password cannot be empty or whitespace")
    if (length < MIN_LENGTH) return Some(`Password must be at least ${MIN_LENGTH} characters`)
    if (length > MAX_LENGTH) return Some(`Password must be at most ${MAX_LENGTH} characters`)
    return None
}

/** The backend's per-rule message from a 422 validation_error. */
export function passwordPolicyMessage(error: unknown): Option<string> {
    if (!isPasswordResetValidationError(error)) return None
    const message = (error.data as { message?: unknown })?.message
    return typeof message === "string" && message.length > 0 ? Some(message) : None
}
