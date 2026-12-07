/**
 * Seats this plugin registers: the left-sidebar panel row and the centre
 * column panel it opens. The host packages own the runtime slots; these rows
 * exist so this package can type its registrations without pulling their type
 * graphs.
 */
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface SlotMap {
        /**
         * Icon for one row in the left sidebar's panel list, under New Session.
         * The row id is the main panel it opens. The sidebar owns the button.
         */
        'sidebar.panellist': {
            kind: 'list';
            scope: 'root';
            owner: {
                /** Requested square edge in pixels. */
                size: number;
                /** Whether this panel is selected in the centre column. */
                active: boolean;
            };
        };
        /**
         * Centre column selected by a left-sidebar panel row. The reserved
         * `conversation` key is the chat; other keys get the session list, not a
         * session binding.
         */
        'main': {
            kind: 'keyed';
            scope: 'root';
        };
    }
}
export {};
//# sourceMappingURL=slots.d.ts.map