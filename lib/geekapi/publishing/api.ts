import "server-only";
import { readAnswer } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type {
  AccountsView,
  ConnectChoiceOffer,
  ConnectOutcome,
  DisconnectOutcome,
  Post,
  ScheduleRequest,
} from "@/lib/geekapi/publishing/types";

/**
 * GeekAPI's api/publishing routes: posts and the connected accounts they go out through. Each method is one call, resolving
 * to what the route promises or throwing the ApiError that says why not. The workspace is never sent: GeekAPI finds it from
 * the token's subject.
 */
export function publishingApi(send: Send) {
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  const id = (value: string) => encodeURIComponent(value);
  const posts = "/api/publishing/posts";
  const accounts = "/api/publishing/accounts";

  return {
    posts: async (limit = 200) => readAnswer<Post[]>(await send(`${posts}?limit=${limit}`)),
    /**
     * Copies a draft into a post, sent through the account at its time. GeekAPI checks every rule (the account's network, a
     * time ahead, a Reel half an hour ahead, YouTube's answers, one post under way per draft and account).
     */
    schedule: async (request: ScheduleRequest) => readAnswer<Post>(await send(posts, json(request))),
    /** Deletes a scheduled post (unscheduling it) or a failed one; the draft stays. Refused (409) for one being sent or sent. */
    deletePost: async (postId: string) => readAnswer<Post>(await send(`${posts}/${id(postId)}`, { method: "DELETE" })),

    accounts: async () => readAnswer<AccountsView>(await send(accounts)),
    startConnect: async (platform: string) =>
      readAnswer<{ authorizationUrl: string }>(await send(`${accounts}/${id(platform)}/connect/start`, { method: "POST" })),
    completeConnect: async (platform: string, code: string, state: string) =>
      readAnswer<ConnectOutcome>(await send(`${accounts}/${id(platform)}/connect/complete`, json({ code, state }))),
    connectChoice: async (choiceId: string) => readAnswer<ConnectChoiceOffer>(await send(`${accounts}/choices/${id(choiceId)}`)),
    chooseAccounts: async (platform: string, choiceId: string, platformAccountIds: string[]) =>
      readAnswer<ConnectOutcome>(await send(`${accounts}/${id(platform)}/connect/choose`, json({ choiceId, platformAccountIds }))),
    disconnectAccount: async (accountId: string) =>
      readAnswer<DisconnectOutcome>(await send(`${accounts}/${id(accountId)}`, { method: "DELETE" })),
  };
}
