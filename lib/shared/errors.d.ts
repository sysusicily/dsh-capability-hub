/**
 * Stable failure codes for this plugin's Remote methods. The Client shows the
 * message; the code stays available for tests and logs.
 */
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        /** The named capability or token is not known. */
        'capability-hub/not-found': {
            readonly key: string;
        };
        /** A wire argument failed validation. */
        'capability-hub/invalid-input': {
            readonly field?: string;
        };
        /** The item belongs to a read-only source. */
        'capability-hub/read-only': {
            readonly key: string;
            readonly reason: string;
        };
        /** A secret field needs the credentials service, which is not mounted. */
        'capability-hub/credentials-unavailable': {
            readonly refs: readonly string[];
        };
        /** An undo token expired or was already consumed. */
        'capability-hub/expired': {
            readonly token: string;
        };
        /** The requested name already exists. */
        'capability-hub/conflict': {
            readonly key: string;
            readonly detail?: string;
        };
        /** A filesystem or configuration write failed. */
        'capability-hub/io-failed': {
            readonly path: string;
            readonly message: string;
        };
        /** An install pipeline step failed. */
        'capability-hub/install-failed': {
            readonly stage: string;
            readonly message: string;
        };
    }
}
/**
 * Build one Remote failure.
 * @param code - stable code.
 * @param message - Chinese diagnostic shown to the user.
 * @param details - structured payload.
 * @returns the error to throw.
 */
export declare function hubError<Code extends 'capability-hub/not-found' | 'capability-hub/invalid-input' | 'capability-hub/read-only' | 'capability-hub/credentials-unavailable' | 'capability-hub/expired' | 'capability-hub/conflict' | 'capability-hub/io-failed' | 'capability-hub/install-failed'>(code: Code, message: string, details: import('@deepseek-ai/dsh-typert-protocol').RemoteErrorDetailsMap[Code]): RemoteError<Code>;
/**
 * Render a caught value for a user-facing message.
 * @param error - caught value.
 * @returns the message text.
 */
export declare function errorText(error: unknown): string;
//# sourceMappingURL=errors.d.ts.map