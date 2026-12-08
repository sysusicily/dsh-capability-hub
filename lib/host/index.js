/**
 * Host entry: wire the two DSH adapters, the third-party scanner, the install
 * pipelines and the Remote service into one plugin. Nothing is written outside
 * DSH; every third-party path is read-only.
 */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { expandHome } from './util.js';
import { SerialQueue } from './util.js';
import { UndoRegistry } from './undo.js';
import { ActivityLog } from './activity.js';
import { DisabledManifest, DisabledSkillProvider } from './skills-state.js';
import { DshMcpAdapter } from './dsh-mcp.js';
import { DshSkillsAdapter } from './dsh-skills.js';
import { ExternalScanner } from './interop/scan.js';
import { defaultAgentContext } from './interop/agents.js';
import { InstallCoordinator } from './install.js';
import { SnapshotBuilder } from './snapshot.js';
import { CapabilityHubRemote } from './remote.js';
/** Services this plugin needs before it can activate. */
export const inject = ['configEditor', 'pluginManager', 'mcpManager', 'tools', 'skills'];
/** Resolve a configured or ambient path. */
function resolvePath(configured, envName, fallback) {
    const fromEnv = process.env[envName];
    const selected = configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback);
    return resolve(expandHome(selected, homedir()));
}
/** The plugin instance. */
export default class CapabilityHubPlugin {
    static inject = inject;
    constructor(ctx, config = {}) {
        const dshHome = resolvePath(config.dshHome, 'DSH_HOME', join(homedir(), '.dsh'));
        const agentsHome = resolvePath(config.agentsHome, 'DSH_AGENTS_HOME', join(homedir(), '.agents'));
        const policy = ctx.get('sandboxPolicy', false);
        const workspaceRoot = resolvePath(config.workspaceRoot ?? policy?.workspaceRoot, 'DSH_WORKSPACE', process.cwd());
        const queue = new SerialQueue();
        const undo = new UndoRegistry();
        const activity = new ActivityLog();
        const manifest = new DisabledManifest(join(dshHome, 'capability-hub'), {
            warn: (message) => { ctx.logger.warn(message); },
        });
        let invalidate = () => { };
        ctx.skills.registerProvider((control) => {
            invalidate = control.invalidate;
            return new DisabledSkillProvider(manifest, control);
        });
        const mcp = new DshMcpAdapter({ ctx, queue, undo, activity });
        const skills = new DshSkillsAdapter({
            ctx,
            dshHome,
            workspaceRoot,
            queue,
            undo,
            activity,
            manifest,
            invalidate: () => { invalidate(); },
        });
        const agentContext = {
            ...defaultAgentContext(config.agents ?? {}),
            home: homedir(),
            agentsHome,
            cwd: workspaceRoot,
        };
        const scanner = new ExternalScanner(agentContext);
        const installs = new InstallCoordinator({ queue, undo, mcp, skills, scanner });
        const builder = new SnapshotBuilder({
            ctx,
            mcp,
            skills,
            scanner,
            agentContext,
            activity,
            profilePatchPath: ctx.configEditor.documentPath,
        });
        const remote = new CapabilityHubRemote(ctx, { ctx, builder, mcp, skills, installs, undo });
        ctx.effect(() => () => {
            remote.dispose();
            mcp.dispose();
            installs.dispose();
            undo.clear();
        }, 'capability-hub disposal');
    }
}
/** Functional form for tests and callers that mount the plugin explicitly. */
export function apply(ctx, config = {}) {
    new CapabilityHubPlugin(ctx, config);
}
//# sourceMappingURL=index.js.map