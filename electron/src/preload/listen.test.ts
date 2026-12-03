import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { listen } from "./listen.ts";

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
