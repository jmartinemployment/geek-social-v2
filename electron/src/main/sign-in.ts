import * as oidc from "openid-client";
import { z } from "zod";
import type { SignInState, StartAnswer } from "../shared/desktop.ts";
import { codeOf } from "./json-file.ts";
import { CorruptFileError, StorageRefusedError, type LockedFile } from "./locked-file.ts";
import { GivenUpError, ListenerFailedError, NoAnswerError, listenForAnswer, type Loopback } from "./loopback.ts";
import { SCOPE } from "./settings.ts";

const WAIT_MS = 5 * 60_000;
const RENEW_WITH_LESS_THAN_MS = 60_000;

/** What is kept on this computer, locked by its secure storage. The access token is not in it. `name` is null when GeekOAuth gave none. */
export const keptSignIn = z.object({ refreshToken: z.string().min(1), name: z.string().min(1).nullable() });
export type KeptSignIn = z.infer<typeof keptSignIn>;

/** The sign-in is over, or there was none. */
export class SignedOutError extends Error {
  constructor(why = "You are signed out.") {
    super(why);
    this.name = "SignedOutError";
  }
}

/** A sign-in that did not finish, in the uploader's own words. */
export class SignInFailure extends Error {
  constructor(words: string, cause?: unknown) {
    super(words, { cause });
    this.name = "SignInFailure";
  }
}

export interface SignInOptions {
  /** GeekOAuth, as a public client: there is no secret. Asked once, and asked again only after it failed. */
  configuration: () => Promise<oidc.Configuration>;
  kept: Pick<LockedFile<KeptSignIn>, "read" | "write" | "remove">;
  openBrowser: (address: string) => Promise<void>;
  changed: (state: SignInState) => void;
  waitMs?: number;
  now?: () => number;
}

interface Access {
  token: string;
  until: number;
}

/**
 * The person's sign-in, all of it in the main process: Authorization Code with PKCE in their own browser, back to this computer.
 * The access token is in memory only. The refresh token is kept locked, is renewed by one call at a time, and each new one is saved
 * before it is used, because GeekOAuth takes an old one only once. When saving a renewed one fails, it is still the one used, and
 * the person is told it will not outlast the app.
 */
export class SignIn {
  readonly #options: SignInOptions;
  #state: SignInState = { kind: "signed-out", why: null };
  #kept: KeptSignIn | null = null;
  #access: Access | null = null;
  #renewing: Promise<Access> | null = null;
  #configuration: Promise<oidc.Configuration> | null = null;
  #waiting: Loopback | null = null;
  /** Set before the first thing a sign-in waits for, so a second one cannot start beside it. */
  #busy = false;
  #givenUp = false;

  constructor(options: SignInOptions) {
    this.#options = options;
  }

  get state(): SignInState {
    return this.#state;
  }

  /** Reads what is kept. A secure storage that says no is said, a file that cannot be read is said, and neither stops the app. */
  async open(): Promise<void> {
    try {
      this.#kept = await this.#options.kept.read();
    } catch (err) {
      this.#kept = null;
      if (err instanceof StorageRefusedError) return this.#become({ kind: "locked", why: err.message });
      if (err instanceof CorruptFileError) {
        try {
          await this.#options.kept.remove();
        } catch (removing) {
          return this.#become({ kind: "signed-out", why: `The sign-in kept on this computer could not be read, and it could not be deleted (${codeOf(removing)}). Sign in again to replace it.` });
        }
        return this.#become({ kind: "signed-out", why: "The sign-in kept on this computer could not be read, so you are signed out. Sign in again." });
      }
      return this.#become({ kind: "signed-out", why: `The sign-in kept on this computer could not be read (${codeOf(err)}), so you are signed out.` });
    }
    this.#become(this.#kept ? { kind: "signed-in", name: this.#kept.name, warning: null } : { kind: "signed-out", why: null });
  }

  /** Opens the browser and waits for it. A second sign-in while one is open is refused, as is one while signed in. */
  async start(): Promise<StartAnswer> {
    if (this.#busy) return { kind: "refused", why: "A sign-in is already open in your browser. Finish it there, or press Stop." };
    if (this.#state.kind === "signed-in") return { kind: "refused", why: "You are already signed in." };
    this.#busy = true;
    this.#givenUp = false;
    try {
      await this.#signIn();
      this.#become({ kind: "signed-in", name: this.#kept?.name ?? null, warning: null });
    } catch (err) {
      this.#access = null;
      this.#become(err instanceof StorageRefusedError ? { kind: "locked", why: err.message } : { kind: "signed-out", why: wordsFor(err) });
    } finally {
      this.#waiting = null;
      this.#busy = false;
    }
    return { kind: "finished" };
  }

  cancel(): void {
    if (!this.#busy) return;
    this.#givenUp = true;
    this.#waiting?.close();
  }

  /** A token that is good for at least a minute more. `renew` asks for another even so, when GeekAPI refused this one. */
  async accessToken(renew = false): Promise<string> {
    const now = this.#now();
    if (!renew && this.#access && this.#access.until - now > RENEW_WITH_LESS_THAN_MS) return this.#access.token;
    this.#renewing ??= this.#renew().finally(() => {
      this.#renewing = null;
    });
    return (await this.#renewing).token;
  }

  /**
   * Ends the sign-in here at once, and at GeekOAuth when it answers. GeekOAuth is asked to end it even when the file kept here
   * could not be deleted, and whatever did not work is said.
   */
  async out(): Promise<void> {
    this.cancel();
    const kept = this.#kept;
    this.#kept = null;
    this.#access = null;
    const said: string[] = [];
    try {
      await this.#options.kept.remove();
    } catch (err) {
      said.push(`The sign-in kept on this computer could not be deleted (${codeOf(err)}).`);
    }
    if (kept) {
      try {
        await oidc.tokenRevocation(await this.#config(), kept.refreshToken, { token_type_hint: "refresh_token" });
      } catch (err) {
        said.push(`GeekOAuth did not answer (${reasonOf(err)}), so the old sign-in ends there by itself within 14 days.`);
      }
    }
    this.#become({ kind: "signed-out", why: said.length === 0 ? null : `You are signed out here. ${said.join(" ")}` });
  }

  #config(): Promise<oidc.Configuration> {
    this.#configuration ??= this.#options
      .configuration()
      .then((configuration) => {
        onlyOnIssuer(configuration);
        return configuration;
      })
      .catch((err: unknown) => {
        // A failure is not kept: the next sign-in or renewal asks GeekOAuth again.
        this.#configuration = null;
        throw err;
      });
    return this.#configuration;
  }

  async #signIn(): Promise<void> {
    const configuration = await this.#config();
    if (this.#givenUp) throw new GivenUpError();
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const loopback = await listenForAnswer(state, this.#options.waitMs ?? WAIT_MS);
    this.#waiting = loopback;
    let answer: URL;
    try {
      if (this.#givenUp) throw new GivenUpError();
      this.#become({ kind: "waiting" });
      // As on the web app, GeekOAuth's own session answers for the person while it lasts: the login page is not forced.
      const address = oidc.buildAuthorizationUrl(configuration, {
        redirect_uri: loopback.redirectUri,
        scope: SCOPE,
        code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: "S256",
        state,
        nonce,
      });
      try {
        await this.#options.openBrowser(address.href);
      } catch (err) {
        throw new SignInFailure("Your browser could not be opened to sign in.", err);
      }
      answer = await loopback.answer;
    } finally {
      loopback.close();
    }
    const tokens = await oidc.authorizationCodeGrant(configuration, answer, { pkceCodeVerifier: codeVerifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true });
    if (this.#givenUp) throw new GivenUpError();
    if (!tokens.refresh_token) throw new SignInFailure("GeekOAuth gave no sign-in that can be kept.");
    const claims = tokens.claims();
    const name = [claims?.display_name, claims?.name, claims?.preferred_username].find((value): value is string => typeof value === "string" && value !== "");
    await this.#keep({ refreshToken: tokens.refresh_token, name: name ?? null }, tokens, "first");
  }

  async #renew(): Promise<Access> {
    const before = this.#kept;
    if (!before) throw new SignedOutError();
    let tokens: oidc.TokenEndpointResponse;
    try {
      tokens = await oidc.refreshTokenGrant(await this.#config(), before.refreshToken);
    } catch (err) {
      if (!(err instanceof oidc.ResponseBodyError) || err.error !== "invalid_grant") throw err;
      await this.#end();
      throw new SignedOutError("Your sign-in has ended. Sign in again.");
    }
    // Signed out while this was on its way: what came back is not kept.
    if (this.#kept !== before) throw new SignedOutError();
    return this.#keep({ ...before, refreshToken: tokens.refresh_token ?? before.refreshToken }, tokens, "renewal");
  }

  async #keep(kept: KeptSignIn, tokens: oidc.TokenEndpointResponse, when: "first" | "renewal"): Promise<Access> {
    if (typeof tokens.expires_in !== "number") throw new SignInFailure("GeekOAuth did not say how long the sign-in lasts.");
    const before = this.#kept;
    let unsaved: unknown = null;
    try {
      await this.#options.kept.write(kept);
    } catch (err) {
      if (when === "first") {
        if (err instanceof StorageRefusedError) throw err;
        throw new SignInFailure(`Your sign-in could not be saved on this computer (${codeOf(err)}), so you are not signed in.`, err);
      }
      // GeekOAuth has already taken the old refresh token back. The new one is the only one that works, so it is kept in memory.
      unsaved = err;
    }
    if (when === "first" && this.#givenUp) {
      // Given up, or signed out, while it was being saved: what was saved is removed again.
      await this.#options.kept.remove();
      throw new GivenUpError();
    }
    if (this.#kept !== before) {
      // Signed out while it was being saved: what was saved is removed again.
      if (unsaved === null) await this.#options.kept.remove();
      throw new SignedOutError();
    }
    this.#kept = kept;
    this.#access = { token: tokens.access_token, until: this.#now() + tokens.expires_in * 1000 };
    if (when === "renewal" && this.#state.kind === "signed-in") {
      const warning = unsaved === null ? null : unsavedWords(unsaved);
      if (this.#state.warning !== warning) this.#become({ kind: "signed-in", name: kept.name, warning });
    }
    return this.#access;
  }

  async #end(): Promise<void> {
    this.#kept = null;
    this.#access = null;
    await this.#options.kept.remove();
    this.#become({ kind: "signed-out", why: "Your sign-in has ended. Sign in again." });
  }

  #become(state: SignInState): void {
    this.#state = state;
    this.#options.changed(state);
  }

  #now(): number {
    return (this.#options.now ?? Date.now)();
  }
}

/** Every address GeekOAuth names for this sign-in is on GeekOAuth itself; a configuration that names another is refused. */
function onlyOnIssuer(configuration: oidc.Configuration): void {
  const metadata = configuration.serverMetadata();
  const origin = new URL(metadata.issuer).origin;
  for (const address of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.revocation_endpoint, metadata.jwks_uri]) {
    if (address === undefined) continue;
    if (!URL.canParse(address) || new URL(address).origin !== origin) throw new SignInFailure("GeekOAuth named an address outside itself, so the uploader did not use it.");
  }
}

function unsavedWords(err: unknown): string {
  const why = err instanceof StorageRefusedError ? "this computer's secure storage refused it" : `the file could not be written (${codeOf(err)})`;
  return `Your renewed sign-in could not be saved on this computer: ${why}. It works until you close the uploader; then you will need to sign in again.`;
}

/** A short code for why a call to GeekOAuth failed, without GeekOAuth's own text. */
function reasonOf(err: unknown): string {
  if (err instanceof oidc.ResponseBodyError) return `${err.error}, HTTP ${err.status}`;
  if (err instanceof oidc.ClientError) return err.code ?? "no code";
  return err instanceof Error ? err.name : "unknown";
}

/** Why a sign-in did not finish, without GeekOAuth's own text. */
function wordsFor(err: unknown): string | null {
  if (err instanceof GivenUpError) return null;
  if (err instanceof NoAnswerError || err instanceof ListenerFailedError || err instanceof SignInFailure || err instanceof SignedOutError) return err.message;
  if (err instanceof oidc.AuthorizationResponseError) return `GeekOAuth did not sign you in (${err.error}).`;
  if (err instanceof oidc.ResponseBodyError) return `GeekOAuth did not sign you in (${err.error}, HTTP ${err.status}).`;
  if (err instanceof oidc.ClientError) {
    if (err.code === "OAUTH_TIMEOUT") return "GeekOAuth did not answer within 30 seconds. Try again.";
    return `GeekOAuth's answer did not pass the uploader's checks (${err.code ?? "no code"}), so you are not signed in.`;
  }
  if (err instanceof TypeError) return "GeekOAuth could not be reached. Check the internet connection and try again.";
  return `The sign-in did not finish: ${err instanceof Error ? err.message : String(err)}`;
}
