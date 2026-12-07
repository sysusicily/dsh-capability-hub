/**
 * Stable failure codes for this plugin's Remote methods. The Client shows the
 * message; the code stays available for tests and logs.
 */
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
/**
 * Build one Remote failure.
 * @param code - stable code.
 * @param message - Chinese diagnostic shown to the user.
 * @param details - structured payload.
 * @returns the error to throw.
 */
export function hubError(code, message, details) {
    return new RemoteError(code, message, details);
}
/**
 * Render a caught value for a user-facing message.
 * @param error - caught value.
 * @returns the message text.
 */
export function errorText(error) {
    if (error instanceof Error)
        return error.message;
    return String(error);
}
//# sourceMappingURL=errors.js.map