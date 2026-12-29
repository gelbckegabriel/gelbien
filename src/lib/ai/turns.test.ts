import { describe, expect, it } from "vitest";
import { currentModel } from "./config";
import { answered, toSend, type ChatTurn } from "./turns";

const user = (content: string): ChatTurn => ({ role: "user", content });
const reply = (content: string): ChatTurn => ({ role: "assistant", content });

describe("a chat", () => {
  it("leaves out a reply that was stopped before it said anything", () => {
    const chat = [user("a"), reply("b"), user("c"), reply("")];
    expect(answered(chat)).toEqual([user("a"), reply("b"), user("c")]);
    expect(toSend([...chat, user("d")], 30)).toEqual([user("a"), reply("b"), user("c"), user("d")]);
  });

  it("starts with the user, however long it has been going on", () => {
    const long = Array.from({ length: 40 }, (_, i) => (i % 2 ? reply(`${i}`) : user(`${i}`)));
    const sent = toSend([...long, user("now")], 30);
    expect([sent[0].role, sent.length, sent.at(-1)]).toEqual(["user", 29, user("now")]);
    expect(toSend([], 30)).toEqual([]);
  });
});

it("a model picked before gives way to the one that took its place", () => {
  expect(["claude-opus-5", "claude-sonnet-5", "claude-haiku-4-5", "claude-opus-5-6"].map(currentModel)).toEqual(["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-opus-5-6"]);
});
