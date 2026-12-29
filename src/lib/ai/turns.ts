/** A chat as it's kept and sent. Pure, so it's unit-tested. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Without the replies that never came: stopped before their first word, or cut by a reload. The providers refuse a chat with an empty message in it. */
export const answered = (turns: ChatTurn[]): ChatTurn[] => turns.filter((t) => t.content.trim());

/** The last `max` turns of a chat, to send. A chat has to start with something the user said. */
export function toSend(turns: ChatTurn[], max: number): ChatTurn[] {
  const last = answered(turns).slice(-max);
  const first = last.findIndex((t) => t.role === "user");
  return first < 0 ? [] : last.slice(first);
}
