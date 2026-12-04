// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// The tools a client sees. Skills and workflows are data (skills/, workflows/, hooks/); these tools run them:
//   skill_list, skill_run       any skill on its own: its instructions, its actions, or one of its scripts
//   workflow_list, workflow_status, workflow_next, workflow_submit   a workflow, one step at a time, in the order the
//                               workflow file sets; the server refuses work on any step but the current one
// The lifecycle code behind the actions is unchanged (src/engine/actions.ts). Forms for gates and consent come from
// the actions and from the script consent below, so they appear in every client that shows MCP forms.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod/v4";
import { actions, inputSchemaOf } from "../engine/actions.js";
import { dispatch } from "../engine/hooks.js";
import { contentDirs, loadSkills, requireSkill, runScript, skillBody } from "../engine/skills.js";
import { loadWorkflows, progressOf, stepActions, stepKind } from "../engine/workflow.js";
import { checkApp, fail, resolveRoot, RuleError } from "../engine/workspace.js";
import { ask, ConsentForm, refused, RO, rootArg, WRITE_ONCE } from "./common.js";
const appOpt = z.string().optional().describe("Application name; names qe-output/<app>/. Needed for actions and workflows");
const wfArg = z.string().default("qe-lifecycle").describe("Workflow name (workflow_list)");
const text = (s, data) => ({ content: [{ type: "text", text: s }], ...(data ? { structuredContent: data } : {}) });
/** RuleError and other failures become a result the model can read; no progress line (the actions log their own). */
const safe = (fn) => async (a, ctx) => {
    try {
        return await fn(a, ctx);
    }
    catch (e) {
        return refused(e instanceof RuleError ? e.reasons : [String(e?.message ?? e)]);
    }
};
const agentText = (name) => {
    for (const d of contentDirs().reverse()) {
        const f = join(d, "agents", `${name}.md`);
        if (existsSync(f))
            return readFileSync(f, "utf-8").replace(/^---\n[\s\S]*?\n---\n/, "");
    }
    return "";
};
function describeAction(a, fixed = {}) {
    const schema = inputSchemaOf(a);
    for (const k of Object.keys(fixed)) {
        delete schema.properties?.[k];
        schema.required = (schema.required ?? []).filter((r) => r !== k);
    }
    return [`### ${a.name}: ${a.title}`, a.description, ...(Object.keys(fixed).length ? [`Fixed by the step: ${JSON.stringify(fixed)}`] : []), "Input (JSON Schema):", "```json", JSON.stringify(schema, null, 1), "```"].join("\n");
}
/** Runs an action with hooks around it: step.before may deny; step.after sees the outcome. */
async function runAction(a, args, ctx, where) {
    const parsed = a.input.safeParse(args);
    if (!parsed.success)
        return refused(parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`));
    const denied = await dispatch({ event: "step.before", ...where, action: a.name, args: parsed.data });
    if (denied)
        return refused([`hook: ${denied}`]);
    const res = await a.run(parsed.data, ctx);
    const waiting = res?.resultType === "input_required" || res?.inputRequests;
    if (!waiting)
        await dispatch({ event: "step.after", ...where, action: a.name, ok: !res?.isError && res?.structuredContent?.ok !== false, message: String(res?.content?.[0]?.text ?? "").slice(0, 300) });
    return res;
}
async function runSkillScript(s, name, args, ctx, root, app) {
    if (!s.scripts.includes(name))
        fail(`skill ${s.name} has no script ${name}; it has: ${s.scripts.join(", ") || "none"}`);
    if (!s.readOnlyScripts.includes(name)) {
        const { answer, pending } = ask(ctx, `script-${s.name}-${name}`, `Run the ${s.name} script ${name} in ${root}?\n\n  node ${name}.mjs ${args.join(" ")}\n\nIt may write files inside the repository.`, ConsentForm);
        if (pending)
            return pending;
        if (!answer.consent)
            return refused(["the person did not consent: the script did not run"]);
    }
    const denied = await dispatch({ event: "script.before", root, app, skill: s.name, script: name, args });
    if (denied)
        return refused([`hook: ${denied}`]);
    const r = await runScript(root, s, name, args);
    const ok = r.code === 0 && !r.timedOut;
    await dispatch({ event: "script.after", root, app, skill: s.name, script: name, args, ok });
    return text([`${s.name}/${name}: ${r.timedOut ? "timed out" : `exit ${r.code}`}`, r.stdout.slice(0, 20000), r.stderr ? `stderr:\n${r.stderr.slice(0, 4000)}` : ""].filter(Boolean).join("\n"), { ok, skill: s.name, script: name, exitCode: r.code, timedOut: r.timedOut, json: r.json ?? null });
}
/** Inside a workflow the workflow names the next step, so the action's own "Next:" hint is replaced by it. */
function withWorkflowNext(res, root, app, wf) {
    if (!res || res.resultType === "input_required" || res.inputRequests || res.isError)
        return res;
    const after = progressOf(root, app, wf).current;
    const note = after ? `Workflow: next step "${after.id}" (${after.title ?? after.id}): call workflow_next.` : `Workflow ${wf.name} is complete.`;
    const content = (res.content ?? []).map((c) => (c.type === "text" ? { ...c, text: String(c.text).replace(/^Next: .*$\n?/m, "").trimEnd() } : c));
    return { ...res, content: [...content, { type: "text", text: note }], ...(res.structuredContent ? { structuredContent: { ...res.structuredContent, next: after ? `workflow_next (step ${after.id})` : "done" } } : {}) };
}
function stepInstructions(wf, s, app) {
    const skill = s.skill ? loadSkills().get(s.skill) : undefined;
    const acts = stepActions(s).map((n) => actions.get(n));
    return [
        `Workflow ${wf.name}, step "${s.id}" (${s.title ?? s.id}) for app ${app}.`,
        `Do the work below, then call workflow_submit with workflow "${wf.name}", step "${s.id}"${acts.length > 1 ? `, action (one of ${acts.map((a) => a.name).join(", ")})` : ""} and input as described. The server checks the input and saves JSON + Markdown under qe-output/${app}/.`,
        "Rules: never write qe-output/ or test files yourself; never answer a gate or consent form for the person.",
        "Send the input schema below. Where the skill text shows the plugin's file format (for example tc_id, kind, a JSON file to write), the server writes that file from your input.",
        ...(s.agents?.length ? [`Agents for this step: ${s.agents.map((x) => `agent-${x}`).join(", ")}${s.agents.some((x) => /reviewer|auditor/.test(x)) ? " (run reviewers in a fresh context, not the one that wrote the work)" : ""}.`] : []),
        "", ...acts.map((a) => describeAction(a, s.args)),
        ...(skill ? ["", `## Skill ${skill.name}`, skillBody(skill).replace(/<app-name>/g, app)] : []),
        ...(s.agents ?? []).map((x) => `\n## Agent ${x}\n${agentText(x)}`)
    ].join("\n");
}
export function registerWorkflowTools(server) {
    server.registerTool("skill_list", {
        title: "List skills",
        description: "Every skill the server has: command skills (lifecycle steps with actions, e.g. qe-plan) and capability skills (know-how and scripts, e.g. planning-tests), with their actions and scripts. Add a skill by adding a folder to skills/.",
        inputSchema: z.object({}), annotations: RO
    }, safe(async () => {
        const list = [...loadSkills().values()].map((s) => ({ name: s.name, kind: s.kind, description: s.description, actions: s.actions, scripts: s.scripts.map((n) => ({ name: n, readOnly: s.readOnlyScripts.includes(n) })), source: s.source }));
        return text(list.map((s) => `${s.name} [${s.kind}]${s.actions.length ? ` actions: ${s.actions.join(", ")}` : ""}${s.scripts.length ? ` scripts: ${s.scripts.map((x) => x.name).join(", ")}` : ""}\n  ${s.description}`).join("\n"), { skills: list });
    }));
    server.registerTool("skill_run", {
        title: "Run a skill on its own",
        description: "Runs one skill outside a workflow. With `script`: the server runs that skill script with node (no shell, inside the repository; scripts that may write ask the person first). With `input`: runs the skill's action (its own checks and gates apply) and saves the result. With neither: returns the skill's instructions and the input its actions expect.",
        inputSchema: z.object({
            skill: z.string().describe("Skill name (skill_list)"), app: appOpt, root: rootArg,
            action: z.string().optional().describe("Which of the skill's actions to run; default: its first"),
            input: z.record(z.string(), z.unknown()).optional().describe("Input for the action (see the skill's instructions)"),
            script: z.string().optional().describe("Name of one of the skill's scripts to run"),
            args: z.array(z.string()).default([]).describe("Arguments for the script; paths must stay inside the repository")
        }),
        annotations: WRITE_ONCE
    }, safe(async ({ skill: name, app, root: r, action, input, script, args }, ctx) => {
        const root = resolveRoot(r), s = requireSkill(loadSkills(), name);
        if (app)
            checkApp(app);
        if (script)
            return runSkillScript(s, script, args, ctx, root, app);
        if (input === undefined) {
            const acts = s.actions.map((n) => actions.get(n));
            return text([`Skill ${s.name} (${s.kind}): ${s.description}`, ...(acts.length ? ["", "Run with skill_run and `input` (plus `action` when there are several):", ...acts.map((a) => describeAction(a))] : []), ...(s.scripts.length ? ["", `Scripts (skill_run with script and args): ${s.scripts.map((n) => `${n}${s.readOnlyScripts.includes(n) ? "" : " (asks consent)"}`).join(", ")}`] : []), "", skillBody(s).replace(/<app-name>/g, app ?? "<app-name>")].join("\n"), { skill: s.name, kind: s.kind, actions: s.actions, scripts: s.scripts });
        }
        if (!s.actions.length)
            fail(`skill ${s.name} has no actions; run one of its scripts or follow its instructions`);
        if (!app)
            fail("app is required to run an action");
        const a = action ?? s.actions[0];
        if (!s.actions.includes(a))
            fail(`skill ${s.name} has no action ${a}; it has: ${s.actions.join(", ")}`);
        return runAction(actions.get(a), { ...input, app, root }, ctx, { root, app, skill: s.name });
    }));
    server.registerTool("workflow_list", {
        title: "List workflows",
        description: "Every workflow (workflows/*.json) with its ordered steps. Add a workflow by adding a JSON file.",
        inputSchema: z.object({}), annotations: RO
    }, safe(async () => {
        const list = [...loadWorkflows().values()].map((w) => ({ name: w.name, description: w.description, steps: w.steps.map((s) => ({ id: s.id, title: s.title ?? s.id, kind: stepKind(s), skill: s.skill ?? null })) }));
        return text(list.map((w) => `${w.name}: ${w.description}\n${w.steps.map((s, i) => `  ${i + 1}. ${s.id} [${s.kind}]${s.skill ? ` ${s.skill}` : ""}`).join("\n")}`).join("\n\n"), { workflows: list });
    }));
    const wfOf = (name) => loadWorkflows().get(name) ?? fail(`no workflow named "${name}"; workflow_list shows them`);
    server.registerTool("workflow_status", {
        title: "Where a workflow run stands",
        description: "Each step of the workflow for an app: done, current, pending or skipped, read from what is saved (gates, documents, results).",
        inputSchema: z.object({ app: z.string(), root: rootArg, workflow: wfArg }), annotations: RO
    }, safe(async ({ app, root: r, workflow }) => {
        const root = resolveRoot(r);
        checkApp(app);
        const p = progressOf(root, app, wfOf(workflow));
        return text([`${workflow} for ${app}: ${p.current ? `current step ${p.current.id}` : "complete"}`, ...p.steps.map((s) => `  ${s.state === "done" ? "[x]" : s.state === "current" ? "[>]" : s.state === "skipped" ? "[-]" : "[ ]"} ${s.id} (${s.kind}${s.skill ? `, ${s.skill}` : ""})`)].join("\n"), { workflow, app, current: p.current?.id ?? null, steps: p.steps });
    }));
    server.registerTool("workflow_next", {
        title: "Run or describe the current workflow step",
        description: "The server picks the current step. Gate steps run the coverage check and ask the person; script steps and auto steps run now; a step the model must write returns its instructions and input schema, to be sent back with workflow_submit.",
        inputSchema: z.object({ app: z.string(), root: rootArg, workflow: wfArg, withGaps: z.string().optional().describe("Gate steps only: the person's reason to approve despite open gaps (10+ characters)") }),
        annotations: WRITE_ONCE
    }, safe(async ({ app, root: r, workflow, withGaps }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        const wf = wfOf(workflow), s = progressOf(root, app, wf).current;
        if (!s)
            return text(`${workflow} for ${app} is complete: every step is done.`, { workflow, app, current: null });
        const where = { root, app, workflow, step: s.id, skill: s.skill };
        const kind = stepKind(s);
        if (kind === "gate")
            return withWorkflowNext(await runAction(actions.get("qe_gate_approve"), { app, root, gate: s.gate, ...(withGaps ? { withGaps } : {}) }, ctx, where), root, app, wf);
        if (kind === "script")
            return withWorkflowNext(await runSkillScript(loadSkills().get(s.skill), s.script, (s.scriptArgs ?? []).map((x) => x.replace(/\{app\}/g, app)), ctx, root, app), root, app, wf);
        if (s.auto)
            return withWorkflowNext(await runAction(actions.get(stepActions(s)[0]), { ...s.args, app, root }, ctx, where), root, app, wf);
        return text(stepInstructions(wf, s, app), { workflow, app, current: s.id, actions: stepActions(s), submit: "workflow_submit" });
    }));
    server.registerTool("workflow_submit", {
        title: "Submit the current step's work",
        description: "Sends the model's output for the current step. The server refuses any step but the current one, checks the input against the action's schema and rules, runs the step's hooks, and saves the result.",
        inputSchema: z.object({
            app: z.string(), root: rootArg, workflow: wfArg, step: z.string().describe("The current step id (workflow_next names it)"),
            action: z.string().optional().describe("When the step allows several actions, which one"),
            input: z.record(z.string(), z.unknown()).default({}).describe("The step's input, as workflow_next described it")
        }),
        annotations: WRITE_ONCE
    }, safe(async ({ app, root: r, workflow, step, action, input }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        const wf = wfOf(workflow), cur = progressOf(root, app, wf).current;
        if (!cur)
            fail(`${workflow} for ${app} is complete`);
        if (cur.id !== step)
            fail(`step "${step}" is not the current step; the current step is "${cur.id}" (workflow_next)`);
        if (stepKind(cur) !== "action")
            fail(`step "${step}" is a ${stepKind(cur)} step: run it with workflow_next`);
        const allowed = stepActions(cur), a = action ?? allowed[0];
        if (!allowed.includes(a))
            fail(`step "${step}" allows ${allowed.join(", ")}, not ${a}`);
        const res = await runAction(actions.get(a), { ...input, ...cur.args, app, root }, ctx, { root, app, workflow, step, skill: cur.skill });
        return withWorkflowNext(res, root, app, wf);
    }));
}
