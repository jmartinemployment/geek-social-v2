import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { LibraryChange, LibraryLocation } from "../shared/desktop.ts";
import { libraryWatches, listen, listenFor, type Ask } from "./listen.ts";

test("listening hands each value on, and the function it returns removes exactly that listener", () => {
  const ear = new EventEmitter();
  const heard: string[] = [];
  const stopFirst = listen<unknown, string>(ear, "upload:progress", (value) => heard.push(`first ${value}`));
  const stopSecond = listen<unknown, string>(ear, "upload:progress", (value) => heard.push(`second ${value}`));
  assert.equal(ear.listenerCount("upload:progress"), 2);

  ear.emit("upload:progress", {}, "10%");
  stopFirst();
  assert.equal(ear.listenerCount("upload:progress"), 1);
  ear.emit("upload:progress", {}, "20%");
  stopSecond();
  assert.equal(ear.listenerCount("upload:progress"), 0);
  ear.emit("upload:progress", {}, "30%");

  assert.deepEqual(heard, ["first 10%", "second 10%", "second 20%"]);
});

test("a page that listens again after each re-render leaves nothing behind once each listening is stopped", () => {
  const ear = new EventEmitter();
  for (let render = 0; render < 50; render += 1) listen(ear, "upload:progress", () => undefined)();
  assert.equal(ear.listenerCount("upload:progress"), 0);
});

test("a watch hears only the changes told for it, and stopping it removes exactly its listener", () => {
  const ear = new EventEmitter();
  const heard: string[] = [];
  const stopOne = listenFor<unknown, { kind: string }>(ear, "library:change", "one", (change) => heard.push(`one ${change.kind}`));
  const stopTwo = listenFor<unknown, { kind: string }>(ear, "library:change", "two", (change) => heard.push(`two ${change.kind}`));
  ear.emit("library:change", {}, { watchId: "one", change: { kind: "files" } });
  ear.emit("library:change", {}, { watchId: "two", change: { kind: "drive" } });
  ear.emit("library:change", {}, { watchId: "three", change: { kind: "files" } });
  stopOne();
  ear.emit("library:change", {}, { watchId: "one", change: { kind: "drive" } });
  assert.equal(ear.listenerCount("library:change"), 1);
  stopTwo();
  assert.equal(ear.listenerCount("library:change"), 0);
  assert.deepEqual(heard, ["one files", "two drive"]);
});

const LOCATION: LibraryLocation = { location: "/Volumes/Seagate/library", volumeId: "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F" };

/** The main process as the page's watches see it: each ask is recorded, and a watch is answered as the test says. */
function mainProcess(answerWatch: () => Promise<unknown> = async () => undefined) {
  const asked: string[] = [];
  const ask: Ask = (channel, ...values) => {
    asked.push(`${channel} ${values.map((value) => (typeof value === "string" ? value : "location")).join(" ")}`);
    return channel === "library:watch" ? answerWatch() : Promise.resolve();
  };
  let made = 0;
  return { asked, ask, newId: () => `watch-${(made += 1)}` };
}

test("each watch asks the main process to listen, hears only its own changes, and its stop stops it and asks no more", () => {
  const ear = new EventEmitter();
  const main = mainProcess();
  const watches = libraryWatches(ear, main.ask, main.newId);
  const heard: string[] = [];
  const stop = watches.onChange(LOCATION, (change) => heard.push(change.kind));
  ear.emit("library:change", {}, { watchId: "watch-1", change: { kind: "files" } });
  ear.emit("library:change", {}, { watchId: "watch-2", change: { kind: "drive" } });
  stop();
  stop();
  ear.emit("library:change", {}, { watchId: "watch-1", change: { kind: "files" } });
  assert.deepEqual(heard, ["files"]);
  assert.deepEqual(main.asked, ["library:watch watch-1 location", "library:unwatch watch-1"]);
  assert.equal(ear.listenerCount("library:change"), 0);
});

test("leaving the page stops all of its watches", () => {
  const ear = new EventEmitter();
  const main = mainProcess();
  const watches = libraryWatches(ear, main.ask, main.newId);
  const heard: string[] = [];
  watches.onChange(LOCATION, (change) => heard.push(`first ${change.kind}`));
  const stopSecond = watches.onChange(LOCATION, (change) => heard.push(`second ${change.kind}`));
  watches.onChange(LOCATION, (change) => heard.push(`third ${change.kind}`));
  stopSecond();
  watches.stopAll();
  for (const watchId of ["watch-1", "watch-2", "watch-3"]) ear.emit("library:change", {}, { watchId, change: { kind: "files" } });
  assert.deepEqual(heard, []);
  assert.equal(ear.listenerCount("library:change"), 0);
  assert.deepEqual(main.asked, [
    "library:watch watch-1 location",
    "library:watch watch-2 location",
    "library:watch watch-3 location",
    "library:unwatch watch-2",
    "library:unwatch watch-1",
    "library:unwatch watch-3",
  ]);
});

test("a watch the main process refuses reaches the listener as a change of drive, so the page checks again and is told why", async () => {
  const ear = new EventEmitter();
  const refusal = Promise.reject(new Error("This call carries something the Geek-Social-v2 website does not send."));
  const main = mainProcess(() => refusal);
  const watches = libraryWatches(ear, main.ask, main.newId);
  const told = Promise.withResolvers<LibraryChange>();
  watches.onChange(LOCATION, told.resolve);
  assert.deepEqual(await told.promise, { kind: "drive" });
});

test("a refusal that comes after the page stopped listening is not told", async () => {
  const ear = new EventEmitter();
  const answer = Promise.withResolvers<unknown>();
  const main = mainProcess(() => answer.promise);
  const watches = libraryWatches(ear, main.ask, main.newId);
  const heard: LibraryChange[] = [];
  const stop = watches.onChange(LOCATION, (change) => heard.push(change));
  stop();
  answer.reject(new Error("refused"));
  // The watch's own handler was attached first, so it has run once this one has.
  await assert.rejects(answer.promise, /refused/);
  assert.deepEqual(heard, []);
});
