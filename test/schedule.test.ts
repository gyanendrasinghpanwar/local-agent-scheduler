import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { plistFor, scriptFor as macScript } from "../src/mac";
import { resultExists, resultFile } from "../src/result";
import { JobStore } from "../src/store";
import { nextRun, parseTime } from "../src/time";
import { ScheduleJob } from "../src/types";
import { registerCommand, scriptFor as windowsScript } from "../src/windows";

function job(overrides: Partial<ScheduleJob> = {}): ScheduleJob {
  return {
    id: "daily-llm-news",
    name: "daily llm news",
    prompt: "llm news $(do-not-run)",
    hour: 16,
    minute: 2,
    repeat: "once",
    fileAccess: "answer-only",
    folder: "/Users/example/Ai",
    wake: "none",
    agentPath: "/Users/example/.local/bin/agent",
    createdAt: "2026-11-28T10:00:00.000Z",
    ...overrides,
  };
}

test("parseTime accepts a 24-hour clock and rejects anything else", () => {
  assert.deepEqual(parseTime("16:02"), { hour: 16, minute: 2 });
  assert.deepEqual(parseTime("4:02"), { hour: 4, minute: 2 });
  assert.equal(parseTime("4:02 pm"), undefined);
  assert.equal(parseTime("24:00"), undefined);
  assert.equal(parseTime("16:60"), undefined);
});

test("nextRun stays today when the time is still ahead", () => {
  const from = new Date(2026, 10, 28, 15, 0, 0);
  const next = nextRun(16, 2, from);
  assert.equal(next.getDate(), 28);
  assert.equal(next.getHours(), 16);
  assert.equal(next.getMinutes(), 2);
});

test("nextRun moves to tomorrow when the time has passed", () => {
  const from = new Date(2026, 10, 28, 16, 3, 0);
  const next = nextRun(16, 2, from);
  assert.equal(next.getDate(), 29);
  assert.equal(next.getHours(), 16);
  assert.equal(next.getMinutes(), 2);
});

test("the answer is always the job id text file in the chosen folder", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "scheduler-"));
  const scheduled = job({ folder });
  try {
    assert.equal(resultFile(scheduled), path.join(folder, "daily-llm-news.txt"));
    assert.equal(resultExists(scheduled), false);
    await writeFile(resultFile(scheduled), "news");
    assert.equal(resultExists(scheduled), true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("saved schedules can be added, edited, and deleted without losing the others", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "scheduler-store-"));
  const store = new JobStore(path.join(folder, "schedules.json"));
  const first = job();
  const second = job({ id: "other-job", name: "other" });
  try {
    assert.deepEqual(await store.list(), []);
    await store.add(first);
    await store.add(second);
    await store.replace({ ...first, prompt: "updated prompt" });
    const saved = await store.list();
    assert.deepEqual(
      saved.map((item) => item.id),
      ["daily-llm-news", "other-job"],
    );
    assert.equal(saved[0]?.prompt, "updated prompt");
    await store.remove(first.id);
    assert.deepEqual((await store.list()).map((item) => item.id), ["other-job"]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a Mac answer-only script reads the prompt from a file and writes the answer beside it", () => {
  const script = macScript(job());
  assert.match(script, /--mode ask/);
  assert.doesNotMatch(script, /--sandbox enabled/);
  assert.doesNotMatch(script, /--force/);
  const live = macScript(job(), true);
  assert.match(live, /--sandbox enabled/);
  assert.match(live, /autoAcceptWebSearch":true/);
  assert.match(live, /WebFetch\(\*\)/);
  assert.doesNotMatch(live, /--mode ask/);
  assert.doesNotMatch(live, /--force/);
  assert.match(script, /daily-llm-news\.prompt\.txt/);
  assert.match(script, /OUT="\$DIR\/daily-llm-news\.txt"/);
  assert.doesNotMatch(script, /\$\(do-not-run\)/);
});

test("a Mac file-editing script is allowed to change the folder", () => {
  const script = macScript(job({ fileAccess: "edit-folder" }));
  assert.match(script, /--force/);
  assert.doesNotMatch(script, /--mode ask/);
});

test("a one-time Mac schedule includes the day and removes itself", () => {
  const when = new Date(2026, 10, 28, 16, 2, 0);
  const plist = plistFor(job(), when);
  assert.match(plist, /<key>Month<\/key>\s*<integer>11<\/integer>/);
  assert.match(plist, /<key>Day<\/key>\s*<integer>28<\/integer>/);
  assert.match(plist, /<key>Hour<\/key>\s*<integer>16<\/integer>/);
  assert.match(plist, /<key>Minute<\/key>\s*<integer>2<\/integer>/);
  assert.match(plist, /Library\/Logs\/local-agent-scheduler\/daily-llm-news\.log/);
  assert.match(plist, /Application Support\/local-agent-scheduler\/daily-llm-news\.sh/);
  assert.doesNotMatch(plist, /\/Users\/example\/Ai\/daily-llm-news\.sh/);
  assert.match(macScript(job()), /rm -f /);
  assert.doesNotMatch(macScript(job({ repeat: "daily" })), /rm -f /);
  assert.doesNotMatch(plistFor(job({ repeat: "daily" }), when), /<key>Month<\/key>/);
});

test("a Windows script writes the same answer file and only wakes when asked", () => {
  const when = new Date(2026, 10, 28, 16, 2, 0);
  const script = windowsScript(job());
  assert.match(script, /daily-llm-news\.txt/);
  assert.match(script, /--mode','ask'/);
  const live = windowsScript(job(), true);
  assert.match(live, /--sandbox','enabled'/);
  assert.match(live, /autoAcceptWebSearch":true/);
  assert.doesNotMatch(live, /--mode','ask'/);
  assert.doesNotMatch(script, /\$\(do-not-run\)/);
  assert.match(script, /Unregister-ScheduledTask/);
  assert.doesNotMatch(windowsScript(job({ repeat: "daily" })), /Unregister-ScheduledTask/);
  assert.match(registerCommand(job({ wake: "once" }), when), /-WakeToRun/);
  assert.doesNotMatch(registerCommand(job({ wake: "none" }), when), /-WakeToRun/);
});
