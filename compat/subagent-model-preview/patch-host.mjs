import { createHash } from 'node:crypto'

export const HOST_PACKAGE = '@sieuno/dsh-subagent-model-preview'
export const HOST_TARGET = '0.2.2-rc.5'
export const NATIVE_HOST_SHA256 = '47837c0cd3cd8259fbdd14b7a477f3df3f928946c5b9e261f35a883411ba3697'

/** Byte-locked overlay of the official published Host, preserving native Remote IDs and errors. */
export function patchHost(source) {
  if (createHash('sha256').update(source).digest('hex') !== NATIVE_HOST_SHA256) {
    throw new Error(`Expected the pinned ${HOST_TARGET} npm subagent Host entry`)
  }
  let text = source.toString()
  const replace = (before, after) => {
    const at = text.indexOf(before)
    if (at === -1 || text.indexOf(before, at + before.length) !== -1) throw new Error(`Host patch anchor drifted: ${before.split('\n')[0]}`)
    text = text.slice(0, at) + after + text.slice(at + before.length)
  }
  const discardClass = name => {
    const start = text.indexOf(`var ${name} = class `)
    const terminator = '\n};\n'
    const end = text.indexOf(terminator, start)
    if (start < 0 || end < start) throw new Error(`Host ${name} class anchor drifted`)
    replace(text.slice(start, end + terminator.length), '')
  }
  discardClass('SubagentError')
  discardClass('SubagentDepthError')
  replace('import { foldConsumedWork } from "@deepseek-ai/dsh-agent";', `import { foldConsumedWork, installModelSelection } from "@deepseek-ai/dsh-agent";
import { SubagentError, SubagentDepthError } from "@deepseek-ai/dsh-subagent";
import originalManifest from "@deepseek-ai/dsh-subagent/package.json" with { type: "json" };
import { accessChildModel, installModelPreviewRemote } from "./model-host.mjs";`)
  replace('var SubagentManager = class {', `var SubagentManager = class {
	selectPreviewModel(request, signal, write) {
		return this.locks.run(request.childSessionId, () => accessChildModel(this, request, signal, write));
	}
	assertPreviewCreation(ancestors, signal) {
		signal.throwIfAborted();
		this.ctx.get("collabEnhancements")?.assertCreationAllowed(ancestors);
	}`)
  // New work sees the native verified creator chain. Restoration and delivery do not enter these paths.
  // Keep native name reservation synchronous. Read the saved policy inside the
  // tracked startup, before resolving routes or starting a backend.
  const prepareCreation = '\n\t\t\tconst collab = this.ctx.get("collabEnhancements");\n\t\t\tif (collab !== void 0) {\n\t\t\t\tawait collab.prepareCreationAllowed(ancestry.ancestors, signal);\n\t\t\t\tthis.assertAdmitting(parent);\n\t\t\t}'
  const trackStartup = '\t\treturn this.trackStartup(ancestry.root, spec.signal, async (signal) => {'
  const localStartup = '\n\t\t\tconst persistence = spec.delivery'
  replace(trackStartup + localStartup, trackStartup + prepareCreation + localStartup)
  replace('\t\t\t\tconst activation = await this.materialize({\n\t\t\t\t\tkind: "local",\n\t\t\t\t\tchildId,\n\t\t\t\t\tprovider: spec.provider,', '\t\t\t\tthis.assertPreviewCreation(ancestry.ancestors, signal);\n\t\t\t\tconst activation = await this.materialize({\n\t\t\t\t\tkind: "local",\n\t\t\t\t\tchildId,\n\t\t\t\t\tprovider: spec.provider,')
  replace('\t\t\t\t\tauthorize: () => {\n\t\t\t\t\t\tthis.assertAdmitting(parent);\n\t\t\t\t\t}\n\t\t\t\t}, ancestry.root, () => {', '\t\t\t\t\tauthorize: () => {\n\t\t\t\t\t\tthis.assertAdmitting(parent);\n\t\t\t\t\t\tthis.assertPreviewCreation(ancestry.ancestors, signal);\n\t\t\t\t\t}\n\t\t\t\t}, ancestry.root, () => {')
  const externalStartup = '\n\t\t\tlet activation;'
  replace(trackStartup + externalStartup, trackStartup + prepareCreation + externalStartup)
  replace('start: (signal) => start({\n\t\t\t\t\t\t...request,\n\t\t\t\t\t\tcwd,\n\t\t\t\t\t\tsignal\n\t\t\t\t\t})', `start: (signal) => {
						this.assertPreviewCreation(ancestry.ancestors, signal);
						return start({ ...request, cwd, signal });
					}`)
  replace('\t\t\t\tif (reservation !== void 0) establishExternalCatalogChild(', '\t\t\t\tthis.assertPreviewCreation(ancestry.ancestors, signal);\n\t\t\t\tif (reservation !== void 0) establishExternalCatalogChild(')
  replace('\t\t\t\tif (inputs.outputSchema !== void 0) structured =', `				if (create === void 0 || create.descriptor.mode === "continuable") installModelSelection(childCtx);
				if (inputs.outputSchema !== void 0) structured =`)
  replace('async assertImageCapable(agent, signal) {\n\t\tconst { provider, model } = agent.options;', `async assertImageCapable(agent, signal) {
		const member = this.resident.get(agent.id);
		const { provider, model } = member?.kind === "local" && member.handle.agent === agent
			&& this.host.identityOf(agent.session)?.mode === "continuable" ? agent.model.current() ?? agent.options : agent.options;`)
  replace('\t\tconstructor(ctx, config) {\n\t\t\tsuper(ctx, "subagents");', `		constructor(ctx, config) {
			if (originalManifest.version !== ${JSON.stringify(HOST_TARGET)}) throw new Error("Subagent model preview requires DSH ${HOST_TARGET}");
			super(ctx, "subagents");`)
  replace('\t\t\t\tthis.manager = manager;', `				this.manager = manager;
				installModelPreviewRemote(childCtx, manager);`)
  return text
}
