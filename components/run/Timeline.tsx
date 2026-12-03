"use client";

import { useEffect, useRef, useState } from "react";
import { useLiveEvent } from "@/components/LiveProvider";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, type BadgeTone } from "@/components/ui";
import { errorText } from "@/lib/errors";
import type { AgentRunUpdatedMessage } from "@/lib/live-protocol";
import { readStored, toolCallsSchema, verdictSchema, type Read, type StoredVerdict } from "@/lib/geekapi/runs/outputs";
import type { AgentRunStep } from "@/lib/geekapi/runs/types";
import { agentWords, stepStatusWords, stepWords, toolOutcomeWords } from "@/lib/words";

/** GeekAPI's largest page of steps; a full page means there may be more. */
const PAGE = 200;

const STATUS_TONE: Record<string, BadgeTone> = { started: "busy", succeeded: "good", failed: "bad" };

/**
 * The run's timeline: every agent's step log in order, with its tool calls, the judge's verdicts and any revision
 * instructions. It catches up when the run moves and after a resync by reading the logs after the last one it holds. A log
 * keeps its number when it finishes, so the read starts before the earliest log still running, and that log is replaced
 * by its finished copy.
 */
export function Timeline({ runId, initial }: { runId: string; initial: AgentRunStep[] }) {
  const [logs, setLogs] = useState<AgentRunStep[]>(() => merged([], initial));
  const [problem, setProblem] = useState<string | null>(null);
  const held = useRef(logs);
  const running = useRef(false);
  const queued = useRef(false);

  // A server render after the run moved brings a fresh first page; it is folded in, never thrown away.
  useEffect(() => {
    held.current = merged(held.current, initial);
    setLogs(held.current);
  }, [initial]);

  async function catchUp() {
    if (running.current) {
      queued.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        queued.current = false;
        const after = readFrom(held.current);
        const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/steps${after === null ? "" : `?after=${after}`}`, {
          cache: "no-store",
        });
        const text = await response.text();
        if (!response.ok) {
          setProblem(`The timeline could not catch up: ${refusalText(text, response.status)}`);
          return;
        }
        const fresh = JSON.parse(text) as AgentRunStep[];
        held.current = merged(held.current, fresh);
        setLogs(held.current);
        setProblem(null);
        if (fresh.length === PAGE) queued.current = true;
      } while (queued.current);
    } catch (err) {
      setProblem(`The timeline could not catch up: ${errorText(err)}`);
    } finally {
      running.current = false;
    }
  }

  useLiveEvent("AgentRunUpdated", (body) => {
    if ((body as Partial<AgentRunUpdatedMessage> | null)?.runId === runId) void catchUp();
  });
  useLiveEvent("resync", () => void catchUp());

  return (
    <div className="space-y-3">
      {problem ? <ErrorNote message={problem} /> : null}
      {logs.length === 0 ? <Notice tone="info">No agent has started yet.</Notice> : null}
      <ol className="space-y-3">
        {logs.map((log) => (
          <li key={log.seq}>
            <LogCard log={log} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Where the next read starts: before the earliest log still running, or after the last one held. */
export function readFrom(logs: AgentRunStep[]): number | null {
  if (logs.length === 0) return null;
  const running = logs.filter((log) => log.status === "started").map((log) => log.seq);
  if (running.length > 0) return Math.min(...running) - 1;
  return Math.max(...logs.map((log) => log.seq));
}

/** The held logs with `fresh` folded in: a log read again replaces its older copy. In order of their numbers. */
export function merged(held: AgentRunStep[], fresh: AgentRunStep[]): AgentRunStep[] {
  const bySeq = new Map(held.map((log) => [log.seq, log]));
  for (const log of fresh) bySeq.set(log.seq, log);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

function refusalText(text: string, status: number): string {
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === "string" && body.error) return body.error;
  } catch {
    // Not JSON: the status says it.
  }
  return `the app answered ${status}`;
}

function LogCard({ log }: { log: AgentRunStep }) {
  const tools = readStored(toolCallsSchema, log.toolCalls, "Its tool calls");
  const verdict = log.agentName === "channel_qa_judge" ? readStored(verdictSchema, log.outputPayload, "The verdict") : null;
  const tokens = (log.promptTokens ?? 0) + (log.completionTokens ?? 0);

  return (
    <article className="rounded-lg border border-border bg-background p-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-xs text-muted-foreground">#{log.seq}</span>
        <h3 className="font-semibold text-brand-maastricht-blue">{agentWords(log.agentName)}</h3>
        {log.attemptNumber > 1 ? <Badge tone="warn">Revision {log.attemptNumber - 1}</Badge> : null}
        <Badge tone={STATUS_TONE[log.status] ?? "neutral"}>{stepStatusWords(log.status)}</Badge>
        <span className="text-xs text-muted-foreground">{stepWords(log.step)}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          <Time value={log.startedAt} />
        </span>
      </header>

      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        {log.modelUsed ? (
          <div>
            <dt className="inline">Model </dt>
            <dd className="inline font-mono">{log.modelUsed}</dd>
          </div>
        ) : null}
        {tokens > 0 ? (
          <div>
            <dt className="inline">Tokens </dt>
            <dd className="inline font-mono">
              {log.promptTokens ?? 0} in, {log.completionTokens ?? 0} out
            </dd>
          </div>
        ) : null}
        {log.durationMs !== null ? (
          <div>
            <dt className="inline">Took </dt>
            <dd className="inline font-mono">{(log.durationMs / 1000).toFixed(1)} s</dd>
          </div>
        ) : null}
      </dl>

      {log.qaCritique ? (
        <div className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="text-xs font-semibold uppercase tracking-wide">What it was asked to change</p>
          <p className="mt-1 whitespace-pre-wrap">{log.qaCritique}</p>
        </div>
      ) : null}

      {verdict ? <Verdict read={verdict} /> : null}

      {log.errorDetails ? <p className="mt-3 whitespace-pre-wrap text-sm text-red-700">{log.errorDetails}</p> : null}

      {!tools.ok ? (
        <p className="mt-3 text-sm text-red-700">{tools.error}</p>
      ) : tools.value && tools.value.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-brand-ocean-blue">
            {tools.value.length === 1 ? "1 tool call" : `${tools.value.length} tool calls`}
          </summary>
          <ul className="mt-2 space-y-1 font-mono text-xs">
            {tools.value.map((call, i) => (
              <li key={i} className={call.outcome === "ok" ? "text-foreground" : "text-red-700"}>
                {call.name} · {toolOutcomeWords(call.outcome)} · {call.ms} ms
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}

function Verdict({ read }: { read: Read<StoredVerdict | null> }) {
  if (!read.ok) return <p className="mt-3 text-sm text-red-700">{read.error}</p>;
  if (!read.value) return null;
  if (read.value.passed) return <p className="mt-3 text-sm font-semibold text-green-800">Every piece passed.</p>;
  return (
    <div className="mt-3 text-sm">
      <p className="font-semibold text-red-700">
        {read.value.violations.length === 1 ? "1 rule broken" : `${read.value.violations.length} rules broken`}
      </p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {read.value.violations.map((violation, i) => (
          <li key={i}>
            <span className="font-semibold">{agentWords(violation.agent)}</span>: {violation.detail}
            {violation.text ? <q className="ml-1 text-muted-foreground">{violation.text}</q> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
