import { buildSectionIndex, planSnapshot, readOrderedState } from './state-model.js';

const stateError = message => new Error(`Nemo prompt actions: ${message}`);

function normalizeChanges(changes) {
    if (!Array.isArray(changes)) throw stateError('changes must be an array.');
    const ordered = new Map();
    for (const change of changes) {
        if (!change || typeof change.identifier !== 'string' || !change.identifier
            || typeof change.enabled !== 'boolean') throw stateError('invalid state change.');
        ordered.set(change.identifier, { identifier: change.identifier, enabled: change.enabled });
    }
    return [...ordered.values()];
}

function sectionIdentifier(section) {
    return section?.querySelector?.('summary > li[data-pm-identifier]')?.dataset?.pmIdentifier
        || section?.querySelector?.('summary [data-pm-identifier]')?.dataset?.pmIdentifier
        || null;
}

function classifierFor(manager) {
    return name => {
        if (typeof manager?.getDividerInfo !== 'function') throw stateError('divider classifier is unavailable.');
        const fake = {
            dataset: {},
            querySelector() { return { textContent: name }; },
        };
        return manager.getDividerInfo(fake, true);
    };
}

function autoResolutionChanges(issues, prompt, parseDirectives, choice) {
    if (!prompt) return null;
    const directives = parseDirectives(prompt.content || '');
    const changes = new Map();
    for (const issue of issues) {
        if (issue.type === 'exclusive' || issue.type === 'category-limit' || issue.type === 'mutual-exclusive-group') {
            const conflicts = [];
            if (issue.conflictingPrompt) conflicts.push(issue.conflictingPrompt);
            if (Array.isArray(issue.conflictingPrompts)) conflicts.push(...issue.conflictingPrompts);
            if (!conflicts.length || (choice !== 'disable-conflicts' && !conflicts.every(item => directives.autoDisable?.includes(item.identifier)))) return null;
            for (const item of conflicts) changes.set(item.identifier, { identifier: item.identifier, enabled: false });
        } else if (issue.type === 'missing-dependency') {
            if ((!directives.autoEnableDependencies && choice !== 'enable-dependencies') || !issue.requiredPrompt) return null;
            changes.set(issue.requiredPrompt.identifier, { identifier: issue.requiredPrompt.identifier, enabled: true });
        } else if (issue.severity === 'error') {
            return null;
        }
    }
    return [...changes.values()];
}

export async function saveToggleChanges(pm, changes, cold = globalThis.NemoColdPrompts, check) {
    if (await cold?.saveToggles?.(pm, changes)) return;
    check?.();
    if (await pm.saveServiceSettings() === false) throw stateError('prompt settings were not saved.');
}

/**
 * Stage 5B.2A: move state-changing Prompt Manager consumers off rendered rows.
 * This adapter deliberately leaves tray/navigation/movement and row virtualization
 * for the following deliveries.
 */
export function installStateActions({
    manager,
    getManager,
    getApi,
    storage,
    getCold = () => globalThis.NemoColdPrompts,
    directivesEnabled = () => false,
    getAllPrompts = () => [],
    validateActivation = () => [],
    parseDirectives = () => ({}),
    showConflict = null,
    report = () => {},
}) {
    const originals = new Map();
    const stats = {
        requested: 0,
        targetMutations: 0,
        resolutionMutations: 0,
        saves: 0,
        batchedSaves: 0,
        cancelled: 0,
        locked: 0,
        failures: 0,
        nativeFallbacks: 0,
        sectionReads: 0,
        masterToggles: 0,
        reconciliationPasses: 0,
    };
    let disposed = false;
    let queue = Promise.resolve();
    const api = () => getApi?.() || 'openai';

    function captureTicket() {
        const pm = getManager?.();
        const rows = readOrderedState(pm);
        const active = pm.activeCharacter;
        const order = pm.getPromptOrderForCharacter(active);
        return {
            pm,
            preset: pm.serviceSettings,
            prompts: pm.serviceSettings.prompts,
            activeId: active?.id,
            presetName: pm.serviceSettings.preset_settings_openai,
            api: api(),
            entries: new Map(order.map(entry => [entry.identifier, entry])),
            sources: new Map(pm.serviceSettings.prompts.map(prompt => [prompt.identifier, prompt])),
            rows,
        };
    }

    function current(ticket) {
        const pm = getManager?.();
        return !disposed && pm === ticket.pm && pm?.serviceSettings === ticket.preset
            && pm?.serviceSettings?.prompts === ticket.prompts
            && pm?.activeCharacter?.id === ticket.activeId
            && pm.serviceSettings.preset_settings_openai === ticket.presetName && api() === ticket.api;
    }

    function assertCurrent(ticket) {
        if (!current(ticket)) throw stateError('preset or active profile changed during the operation.');
    }

    function checkStructure(ticket) {
        assertCurrent(ticket);
        // Some hosts return a new array view over the same live order entries.
        const order = ticket.pm.getPromptOrderForCharacter(ticket.pm.activeCharacter);
        if (!Array.isArray(order) || order.length !== ticket.entries.size || ticket.prompts.length !== ticket.sources.size
            || order.some((entry, i) => entry !== ticket.entries.get(ticket.rows[i].identifier)
                || entry.identifier !== ticket.rows[i].identifier)
            || ticket.prompts.some(prompt => ticket.sources.get(prompt.identifier) !== prompt)) {
            throw stateError('prompt order or source changed during the operation.');
        }
    }

    function allowed(ticket, identifier) {
        const prompt = ticket.sources.get(identifier);
        if (!prompt) throw stateError(`prompt source is missing: ${identifier}`);
        return Boolean(ticket.pm.isPromptToggleAllowed(prompt));
    }

    function entryFor(ticket, identifier) {
        const entry = ticket.entries.get(identifier);
        if (!entry) throw stateError(`prompt order entry is missing: ${identifier}`);
        return entry;
    }

    function ask(issues, identifier) {
        if (typeof showConflict !== 'function') return Promise.resolve(false);
        return new Promise((resolve, reject) => {
            let settled = false;
            const finish = value => {
                if (settled) return;
                settled = true;
                resolve(value);
            };
            try { showConflict(issues, identifier, finish, { deferChanges: true }); }
            catch (error) { reject(error); }
        });
    }

    function prepareView(ticket) {
        const prompts = getAllPrompts();
        const index = validateActivation.prepareBatch(prompts);
        ticket.view = { prompts, index, rows: new Map(prompts.map(row => [row.identifier, row])) };
        return ticket.view;
    }

    async function validateEnable(ticket, identifier) {
        if (!directivesEnabled()) return { proceed: true, resolution: [] };
        const view = ticket.useIndex && (ticket.view || prepareView(ticket));
        const allPrompts = view ? view.prompts : getAllPrompts();
        const issues = validateActivation(identifier, view ? view.index.candidates(identifier) : allPrompts) || [];
        if (!issues.length) return { proceed: true, resolution: [] };
        // Resolve on a temporary view. A dependency must satisfy its own rules
        // before any native flags are changed, even when several paths share it.
        const projected = new Map();
        function copy(row) {
            if (!projected.has(row.identifier)) projected.set(row.identifier, { ...row });
            return projected.get(row.identifier);
        }
        function candidates(id) {
            return (view ? view.index.candidates(id) : allPrompts).map(copy);
        }
        candidates(identifier);
        const visiting = new Set();
        const resolved = new Map();
        async function visit(id, problems) {
            if (visiting.has(id)) throw stateError(`cyclic dependency at ${id}.`);
            visiting.add(id);
            let changes = autoResolutionChanges(problems, projected.get(id), parseDirectives);
            if (!changes || (problems.length && !problems.some(issue => issue.severity === 'error'))) {
                if (ticket.unattended) throw stateError(`confirmation required for ${id}.`);
                ticket.view = null;
                const choice = await ask(problems, id);
                checkStructure(ticket);
                if (!choice) return false;
                changes = autoResolutionChanges(problems, projected.get(id), parseDirectives, choice);
                if (!changes) throw stateError(`unresolved conflicts for ${id}.`);
            }
            for (const change of changes) {
                const next = change.identifier;
                if (!ticket.entries.has(next) || !allowed(ticket, next)) throw stateError(`unavailable dependency or conflict: ${next}.`);
                if (visiting.has(next) || (resolved.has(next) && resolved.get(next).enabled !== change.enabled)) {
                    throw stateError(`cyclic or incompatible dependency at ${next}.`);
                }
                const row = projected.get(next);
                if (row.enabled === change.enabled) continue;
                if (change.enabled && !await visit(next, validateActivation(next, candidates(next)) || [])) return false;
                row.enabled = change.enabled;
                resolved.set(next, change);
            }
            visiting.delete(id);
            return true;
        }
        if (!await visit(identifier, issues)) {
            stats.cancelled++;
            return { proceed: false, resolution: [] };
        }
        if ([...resolved.values()].some(change => change.enabled)) {
            projected.get(identifier).enabled = true;
            for (const id of [identifier, ...resolved.keys()]) {
                if (!projected.get(id).enabled) continue;
                // Validate as an activation, excluding the candidate itself from group counts.
                projected.get(id).enabled = false;
                const blocked = validateActivation(id, candidates(id))?.some(issue => issue.severity === 'error');
                projected.get(id).enabled = true;
                if (blocked) throw stateError(`incompatible dependency at ${id}.`);
            }
        }
        return { proceed: true, resolution: [...resolved.values()] };
    }

    function mutate(ticket, change, before) {
        if (!allowed(ticket, change.identifier)) {
            stats.locked++;
            return false;
        }
        const entry = entryFor(ticket, change.identifier);
        if (entry.enabled === change.enabled) return false;
        if (!before.has(change.identifier)) before.set(change.identifier, { entry, enabled: entry.enabled });
        before.get(change.identifier).staged = change.enabled;
        entry.enabled = change.enabled;
        const row = ticket.view?.rows.get(change.identifier);
        if (row) row.enabled = change.enabled;
        const counts = ticket.pm.tokenHandler?.getCounts?.();
        if (counts) counts[change.identifier] = null;
        return true;
    }

    // Tell open UI (tray cards, section counters) as soon as state changes,
    // not after the settings save round-trip (ST debounces it by ~1 s).
    function announce(identifiers) {
        const doc = globalThis.document;
        if (!doc?.dispatchEvent || typeof globalThis.CustomEvent !== 'function') return;
        try { doc.dispatchEvent(new CustomEvent('nemo-prompt-states-changed', { detail: { identifiers: [...identifiers] } })); }
        catch (error) { report(error); }
    }

    function rollback(ticket, before) {
        for (const { entry, enabled, staged } of before.values()) {
            if (entry.enabled === staged) entry.enabled = enabled;
        }
        if (before.size && current(ticket)) {
            announce(before.keys());
            try { ticket.pm.render?.(); }
            catch (error) { report(error); }
        }
    }

    async function persist(ticket, edits) {
        const changes = new Map();
        for (const before of edits) for (const [id, { entry }] of before) changes.set(id, entry.enabled);
        checkStructure(ticket);
        await saveToggleChanges(ticket.pm, changes, getCold?.(), () => checkStructure(ticket));
    }

    /**
     * Apply one change. Without `batch`, it redraws and saves immediately. With a
     * batch, the mutation, redraw request and toggle pause are recorded and the
     * caller saves once for the whole batch (ST debounces each save by ~1 s, so
     * ten sequential saves made "toggle all" and snapshots take 10+ seconds).
     */
    async function commitOne(ticket, change, batch = null) {
        assertCurrent(ticket);
        stats.requested++;
        if (!allowed(ticket, change.identifier)) {
            stats.locked++;
            return { changed: false, targetChanged: false, resolutionChanged: 0, locked: true, cancelled: false };
        }
        const targetEntry = entryFor(ticket, change.identifier);
        if (targetEntry.enabled === change.enabled) {
            return { changed: false, targetChanged: false, resolutionChanged: 0, locked: false, cancelled: false };
        }
        const targetPrompt = ticket.sources.get(change.identifier);
        const run = async () => {
            assertCurrent(ticket);
            let resolution = [];
            if (change.enabled) {
                const decision = await validateEnable(ticket, change.identifier);
                if (!decision.proceed) {
                    return { changed: false, targetChanged: false, resolutionChanged: 0, locked: false, cancelled: true };
                }
                resolution = decision.resolution;
            }
            assertCurrent(ticket);
            const before = new Map();
            let resolutionChanged = 0;
            let toggleToken;
            try {
                if (!batch) toggleToken = manager.beginToggle?.();
                else if (!Object.hasOwn(batch, 'toggleToken')) batch.toggleToken = manager.beginToggle?.();
                for (const related of resolution) {
                    if (mutate(ticket, related, before)) resolutionChanged++;
                }
                const targetChanged = mutate(ticket, change, before);
                if (!before.size) {
                    return { changed: false, targetChanged: false, resolutionChanged: 0, locked: false, cancelled: false };
                }
                assertCurrent(ticket);
                if (!batch) {
                    ticket.pm.render?.();
                    announce(before.keys());
                }
                if (typeof ticket.pm.saveServiceSettings !== 'function') throw stateError('native saveServiceSettings is unavailable.');
                if (batch) {
                    // The batch owns the save, rollback and the end of this toggle pause.
                    batch.pending.push({ before });
                    stats.targetMutations += targetChanged ? 1 : 0;
                    stats.resolutionMutations += resolutionChanged;
                    return { changed: true, targetChanged, resolutionChanged, locked: false, cancelled: false };
                }
                await persist(ticket, [before]);
                before.clear(); // A completed write must not be rolled back on a later switch.
                checkStructure(ticket);
                stats.saves++;
                stats.targetMutations += targetChanged ? 1 : 0;
                stats.resolutionMutations += resolutionChanged;
                return { changed: true, targetChanged, resolutionChanged, locked: false, cancelled: false };
            } catch (error) {
                rollback(ticket, before);
                throw error;
            } finally {
                if (toggleToken !== undefined) manager.endToggle?.(toggleToken);
            }
        };
        const cold = getCold?.();
        if (change.enabled && !cold?.isGhostPreset?.() && typeof cold?.withBody === 'function'
            && (!cold.isCold || cold.isCold(targetPrompt))) {
            ticket.view = null;
            return cold.withBody(targetPrompt, run);
        }
        return run();
    }

    function enqueue(work) {
        let ticket;
        try { ticket = captureTicket(); } catch (error) { return Promise.reject(error); }
        const next = queue.catch(() => {}).then(async () => {
            if (disposed) throw stateError('adapter was disposed.');
            checkStructure(ticket);
            return work(ticket);
        });
        queue = next;
        next.finally(() => { if (queue === next) queue = Promise.resolve(); }).catch(() => {});
        return next;
    }

    async function applyChanges(ticket, changes, { interactive = true, snapshot = false } = {}) {
        const normalized = normalizeChanges(changes);
        const result = { requested: normalized.length, changed: 0, targetChanged: 0, resolutionChanged: 0, locked: 0, cancelled: 0 };
        ticket.unattended = !interactive;
        ticket.useIndex = Boolean(validateActivation.prepareBatch && (snapshot || !interactive || normalized.length > 1));
        const batch = normalized.length > 1 || snapshot || !interactive ? { pending: [] } : null;
        try {
            for (const change of normalized) {
                if (disposed) throw stateError('adapter was disposed.');
                const one = await commitOne(ticket, change, batch);
                if (one.changed) result.changed++;
                if (one.targetChanged) result.targetChanged++;
                result.resolutionChanged += one.resolutionChanged;
                if (one.locked) result.locked++;
                if (one.cancelled) result.cancelled++;
            }
            if (!interactive && (result.locked || result.cancelled ||
                normalized.some(change => entryFor(ticket, change.identifier).enabled !== change.enabled))) {
                throw stateError('automatic changes could not be applied together.');
            }
            if ((snapshot || !interactive) && ticket.useIndex && directivesEnabled()) {
                const view = ticket.view || prepareView(ticket);
                for (const row of view.prompts) {
                    if (!row.enabled || !ticket.entries.has(row.identifier)) continue;
                    if (view.index.dependencies(row.identifier).some(required => !required?.enabled)) {
                        throw stateError(`missing dependency for ${row.identifier}.`);
                    }
                }
            }
            if (batch?.pending.length) {
                checkStructure(ticket);
                const edits = batch.pending.map(p => p.before);
                ticket.pm.render?.();
                announce(new Set(edits.flatMap(before => [...before.keys()])));
                await persist(ticket, edits);
                batch.saved = true;
                checkStructure(ticket);
                stats.saves++;
                stats.batchedSaves++;
            }
        } catch (error) {
            // Keep each original value and the last value staged by this batch.
            if (batch?.pending.length && !batch.saved) {
                const combined = new Map();
                for (const { before } of batch.pending) {
                    for (const [id, edit] of before) {
                        if (!combined.has(id)) combined.set(id, edit);
                        else combined.get(id).staged = edit.staged;
                    }
                }
                rollback(ticket, combined);
            }
            throw error;
        } finally {
            if (batch && Object.hasOwn(batch, 'toggleToken')) manager.endToggle?.(batch.toggleToken);
        }
        return result;
    }

    async function reconcile(ticket, savedIds, scope) {
        const universe = scope && new Set(scope.identifiers);
        const requested = new Set(savedIds);
        if (scope && (ticket.presetName !== scope.preset || ticket.activeId !== scope.profile)) {
            throw stateError('snapshot belongs to a different preset or profile.');
        }
        function planCurrent() {
            checkStructure(ticket);
            const rows = readOrderedState(ticket.pm);
            const plan = planSnapshot(rows, savedIds);
            // Old snapshots contain only enabled IDs. Missing IDs make replacement ambiguous.
            const active = rows.filter(row => row.toggleAllowed && row.enabled).length;
            const locked = rows.filter(row => !row.toggleAllowed && !row.enabled && requested.has(row.identifier)).length;
            const changes = plan.changes.filter(change => universe ? universe.has(change.identifier)
                : (!plan.missing.length && !locked) || change.enabled);
            return { ...plan, changes, active, lockedRequested: locked };
        }
        const plan = planCurrent();
        if (directivesEnabled() && validateActivation.prepareBatch) {
            const view = prepareView(ticket);
            const planned = new Map(plan.changes.map(change => [change.identifier, change]));
            const retained = new Set(ticket.rows.filter(row => planned.get(row.identifier)?.enabled ?? row.enabled)
                .map(row => row.identifier));
            // Set iteration also visits newly retained transitive dependencies.
            for (const id of retained) {
                for (const dependency of view.index.dependencies(id)) {
                    if (!dependency || retained.has(dependency.identifier)) continue;
                    if (!parseDirectives(view.rows.get(id).content).autoEnableDependencies) continue;
                    const key = dependency.identifier;
                    retained.add(key);
                    if (dependency.enabled) planned.delete(key);
                    else if (view.rows.get(id).enabled) planned.set(key, { identifier: key, enabled: true });
                }
            }
            plan.changes = [...planned.values()];
        }
        // Disable first so enabling a dependent can restore prerequisites. Never
        // undo a resolved dependency in a later pass to force an impossible snapshot.
        plan.changes.sort((left, right) => Number(left.enabled) - Number(right.enabled));
        if (plan.changes.length) stats.reconciliationPasses++;
        const result = await applyChanges(ticket, plan.changes, { snapshot: true });
        return { ...result, plan: planCurrent() };
    }

    function sectionIndex() {
        const rows = readOrderedState(getManager?.());
        stats.sectionReads++;
        return buildSectionIndex(rows, classifierFor(manager));
    }

    function countsFor(section, descendants) {
        const id = sectionIdentifier(section);
        if (!id) throw stateError('section identifier is unavailable.');
        return sectionIndex().counts(id, descendants);
    }

    function wrap(name, factory) {
        const original = manager?.[name];
        if (typeof original !== 'function') return;
        const handler = factory(original);
        const replacement = function (...args) {
            if (disposed) return original.apply(this, args);
            return handler.apply(this, args);
        };
        originals.set(name, { original, replacement });
        manager[name] = replacement;
    }

    wrap('paintSectionCounts', original => function (sections) {
        let index;
        try { if (api() === 'openai') index = sectionIndex(); }
        catch (error) { report(error); }
        if (!index) return original.call(this, sections);
        return original.call(this, sections, section => {
            const id = sectionIdentifier(section);
            return index.getSection(id) ? index.counts(id) : this.getAggregatedCounts(section);
        });
    });

    wrap('applySnapshot', original => async function (...args) {
        let currentApi;
        try { currentApi = api(); }
        catch (error) { stats.failures++; report(error); return original.apply(this, args); }
        if (currentApi !== 'openai') { stats.nativeFallbacks++; return original.apply(this, args); }
        try {
            const saved = storage.getSnapshot(currentApi);
            if (!Array.isArray(saved)) {
                this.showStatusMessage?.('No snapshot taken.', 'error');
                return;
            }
            this.showStatusMessage?.(`Applying snapshot from canonical prompt state…`, 'info', 5000);
            const scope = storage.getSnapshotScope?.(currentApi);
            const result = await enqueue(ticket => reconcile(ticket, saved, scope));
            const unresolved = result.plan.changes.length + result.plan.missing.length + result.plan.lockedRequested;
            if (unresolved) {
                this.showStatusMessage?.(`Snapshot incomplete. ${unresolved} missing, locked or unresolved. ${result.plan.active} toggleable prompt(s) active.`, 'warning', 7000);
            } else {
                this.showStatusMessage?.(`Snapshot applied. ${result.plan.active} prompt(s) are active.`, 'success');
            }
            return result;
        } catch (error) {
            stats.failures++; report(error);
            this.showStatusMessage?.(`Error applying snapshot: ${error.message}`, 'error');
        }
    });

    wrap('restorePromptStates', original => async function (...args) {
        let currentApi;
        try { currentApi = api(); }
        catch (error) { stats.failures++; report(error); return original.apply(this, args); }
        if (currentApi !== 'openai') { stats.nativeFallbacks++; return original.apply(this, args); }
        try {
            const saved = storage.getPromptStates();
            if (!Array.isArray(saved)) return;
            const rows = readOrderedState(getManager?.());
            const present = new Set(rows.map(row => row.identifier));
            const matched = new Set(saved.filter(id => present.has(id))).size;
            const result = await enqueue(ticket => reconcile(ticket, saved));
            this.showPromptRestorationNotification?.(matched, result.targetChanged);
            return result;
        } catch (error) {
            stats.failures++; report(error);
            this.showStatusMessage?.(`Error restoring prompt states: ${error.message}`, 'error');
        }
    });

    wrap('getSectionDirectCounts', original => function (section, ...args) {
        let currentApi;
        try { currentApi = api(); }
        catch { return original.call(this, section, ...args); }
        if (currentApi !== 'openai') { stats.nativeFallbacks++; return original.call(this, section, ...args); }
        try { return countsFor(section, false); }
        catch (error) { stats.failures++; report(error); return original.call(this, section, ...args); }
    });

    wrap('getAggregatedCounts', original => function (section, ...args) {
        let currentApi;
        try { currentApi = api(); }
        catch { return original.call(this, section, ...args); }
        if (currentApi !== 'openai') { stats.nativeFallbacks++; return original.call(this, section, ...args); }
        try { return countsFor(section, true); }
        catch (error) { stats.failures++; report(error); return original.call(this, section, ...args); }
    });

    wrap('handleContainerClick', original => function (event, ...args) {
        let currentApi;
        try { currentApi = api(); }
        catch { return original.call(this, event, ...args); }
        if (currentApi !== 'openai') { stats.nativeFallbacks++; return original.call(this, event, ...args); }
        const masterToggle = event?.target?.closest?.('.nemo-section-master-toggle');
        if (!masterToggle) return original.call(this, event, ...args);
        const section = masterToggle.closest?.('details.nemo-engine-section');
        if (!section) return original.call(this, event, ...args);
        event.preventDefault?.();
        event.stopPropagation?.();
        stats.masterToggles++;
        void enqueue(async ticket => {
            const index = sectionIndex();
            const id = sectionIdentifier(section);
            const descriptor = id ? index.getSection(id) : null;
            if (!descriptor) throw stateError('section metadata is unavailable.');
            const rows = descriptor.memberIds.map(memberId => index.getRow(memberId)).filter(Boolean);
            const toggleable = rows.filter(row => row.toggleAllowed);
            const enable = toggleable.some(row => !row.enabled);
            const changes = toggleable.filter(row => row.enabled !== enable)
                .map(row => ({ identifier: row.identifier, enabled: enable }));
            const result = await applyChanges(ticket, changes);
            let cursor = section;
            while (cursor) {
                this.updateSectionCount?.(cursor);
                cursor = cursor.parentElement?.closest?.('details.nemo-engine-section') || null;
            }
            return result;
        }).catch(error => {
            stats.failures++; report(error);
            this.showStatusMessage?.(`Section toggle failed: ${error.message}`, 'error');
        });
    });

    return {
        whenSettled: () => queue,
        togglePrompt(identifier) {
            return enqueue(ticket => applyChanges(ticket, [{ identifier, enabled: !entryFor(ticket, identifier).enabled }]));
        },
        applyChanges: (changes, options) => enqueue(ticket => applyChanges(ticket, changes, options)),
        reconcile: saved => enqueue(ticket => reconcile(ticket, saved)),
        getStats: () => ({ ...stats, attached: !disposed && originals.size > 0, stage: '5B.2A/5', virtualized: false }),
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const [name, pair] of originals) if (manager[name] === pair.replacement) manager[name] = pair.original;
            originals.clear();
        },
    };
}
