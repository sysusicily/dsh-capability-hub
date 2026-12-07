/**
 * Presentation helpers shared by the cards, the sidebar and the drawer. None of
 * them invents data: an unknown tool count, update time or diagnostic is shown
 * as unknown rather than as a plausible-looking mock.
 */
import type { AgentId, AgentView, CapabilityItem, HubSnapshot } from '../shared/types.js';
/** Deterministic avatar colour from a display name, matching the prototype hash. */
export declare function colorFor(name: string): string;
/** First character shown by the avatar tile. */
export declare function initialOf(name: string): string;
/** Lookup map for the snapshot's agents. */
export declare function agentsById(snapshot: HubSnapshot | null): Map<AgentId, AgentView>;
/** Short label for an agent chip. */
export declare function shortOf(agent: AgentView | undefined, id: AgentId): string;
/** Human status label. */
export declare function statusLabel(item: CapabilityItem): string;
/** Badge tone class for a status. */
export declare function statusTone(item: CapabilityItem): string;
/** Whether the capability is present in DSH. */
export declare function inDsh(item: CapabilityItem): boolean;
/** The source line the meta row shows. */
export declare function sourceText(item: CapabilityItem): string;
/** The tool meta the card and overview show. */
export declare function toolText(item: CapabilityItem): string;
/** The update time, or an em dash when a read-only source cannot report one. */
export declare function updatedText(item: CapabilityItem): string;
/** The mono identifier under an MCP name. */
export declare function targetId(item: CapabilityItem): string;
/** Whether an item has a real failure/pending diagnostic to show. */
export declare function diagnostic(item: CapabilityItem): string | undefined;
/** Why a non-DSH chip is disabled. */
export declare const READ_ONLY_HINT = "\u53EA\u8BFB\uFF0C\u4E0D\u4F1A\u4FEE\u6539\u8BE5 Agent \u914D\u7F6E";
/** Why a non-DSH row cannot be toggled in the drawer. */
export declare const DSH_ONLY_HINT = "capability-hub \u53EA\u5199\u5165 DSH\uFF1B\u5176\u5B83 Agent \u4EC5\u53EA\u8BFB\u5C55\u793A";
//# sourceMappingURL=view.d.ts.map