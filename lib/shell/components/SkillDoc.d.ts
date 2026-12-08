/**
 * Readable view of a SKILL.md. Frontmatter becomes a short summary; the body
 * is rendered as text. The raw file stays one toggle away.
 */
import { type ReactNode } from 'react';
/** One frontmatter field, already flattened to a single line by the Host. */
interface FrontmatterEntry {
    key: string;
    value: string;
}
/** Split a `---` header from the markdown body. A missing header leaves the whole text as body. */
export declare function splitSkillMarkdown(markdown: string): {
    entries: FrontmatterEntry[];
    body: string;
};
/** File location: the name stays visible, the directory truncates. */
export declare function PathLine({ path, onCopy }: {
    path: string;
    onCopy: () => void;
}): ReactNode;
/** The definition tab: read the skill as prose, or switch to the original file. */
export declare function SkillDoc({ markdown, path, truncated, onCopy }: {
    markdown: string;
    path?: string;
    truncated: boolean;
    onCopy: (text: string) => void;
}): ReactNode;
export {};
//# sourceMappingURL=SkillDoc.d.ts.map