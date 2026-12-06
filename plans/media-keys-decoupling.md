# Media keys: take them off this Mac

## Context
- The media server's keys were made on this Mac and moved to Railway by the clipboard. Railway seals the signing key, so no one can read it back. Keys A and B exist only in Railway and in the VPS `.env` that is not yet written.
- The public half of the signing pair is one file on this Mac: `~/media-keys/public-key.txt`.
- The clipboard no longer holds the signing key. On 6 Dec afternoon it held 30 characters; the key is 184.
- The Railway CLI is linked from this Mac. Linking Geek-Social-v2 to the GeekAPI project would make `railway up` in that folder deploy to GeekAPI.
- 12 commits on `main` are not on `origin`, and the VPS update routine pulls from `origin`.
- Runtime does not depend on this Mac. GeekAPI runs on Railway. The media server will run on the VPS from its own `.env`.

## Goal
No key or secret exists on one device only. Losing this Mac should cost a login, not a regenerated key. Every setup step names where its secrets come from and where they go.

## Non-goals
- Changing what runs where. The architecture stays.
- The RAG secrets (handoff item 5). That is a separate rotation.
- Pushing commits, and the Vercel deploy a push triggers. Those are the owner's call.

## Decisions (proposed; the owner confirms each one in Phase 0)
1. **Durable copy in a password manager.** The manager holds the private signing key, key A and key B. Each entry records where its value is set: the Railway variable name, and the VPS `.env` key.
2. **Public key in the repo.** `geek-social-vps/media-signing-public-key.txt`. It is not secret. The VPS checkout has it after `git pull`, so the VPS `.env` line comes from the repo file, not from this Mac.
3. **No clipboard and no `~/media-keys`.** Values go from the manager into Railway with `railway variable set NAME --stdin --skip-deploys`. They are never written to disk in plain form. `~/media-keys` is deleted at the end of Phase 2.
4. **No linked folder.** Runbook commands pass the IDs with `-p`, `-s` and `-e`, so no folder gets linked. Project `de6ac613-03cf-401d-b01a-cadc6042deb5`, service `a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3`, environment `b264a128-d2ad-4989-970d-e85294f9b4dc`.
5. **Signing key: regenerate.** The old private value cannot be read back from Railway. No token or stored file depends on the old key, because the media server has not started on the VPS. Generate a new pair. Put the new private half in the manager and in Railway, and the new public half in the repo. GeekAPI redeploys once.
6. **Keys A and B: rotate together.** Generate both new. Set them in GeekAPI and the VPS `.env` in the same change window.

## Phases

### Phase 0: Decide (owner)
- Pick the password manager.
- Confirm that no copy of the old signing key, key A or key B exists elsewhere. You check this; the chat does not.
- Confirm or change decisions 1 to 6.
- Done when: each decision is confirmed or changed in this file.

### Phase 1: Repo and runbook
- Add `geek-social-vps/media-signing-public-key.txt` with the new public half from Phase 2.
- Rewrite `geek-social-vps/DEPLOY.md` steps 1 to 3. No clipboard, no `~/media-keys`, no `railway link`. Every value comes from the manager or the repo file.
- Done when: DEPLOY.md does not mention the clipboard, `~/media-keys` or `railway link`.

### Phase 2: Generate and store (this Mac, once)
1. Generate the signing key in a temporary directory. Derive the public half into the repo file.
2. Save the private half as a manager entry. Delete the PEM with `rm -P`.
3. Generate keys A and B. Save each as a manager entry.
4. Delete `~/media-keys`.
- Done when: three manager entries exist, and `~/media-keys` is gone.

### Phase 3: Railway (one GeekAPI deploy)
1. Set these from the manager with `--stdin --skip-deploys`: `GEEK_SOCIAL_MEDIA_API_KEY` (key A), `GEEK_API_MEDIA_SIGNING_KEY`, and `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` (key B). Set `GEEK_SOCIAL_MEDIA_URL` to `https://geek-media.geekatyourspot.com`.
2. Check `GEEK_API_CALLERS` includes `geek-social-media`. Names only.
3. Remove `GEEK_API_MEDIA_PUBLIC_KEY` from GeekAPI if it is set. The settings reader in `RepurposingMediaSettings.cs` does not read it.
4. Deploy once.
- Done when: `/health` returns 200, and the deployment stays up for 10 minutes.

### Phase 4: VPS (DEPLOY.md step 3, after Phase 3)
- Write `.env` with the public key from the repo file, key A and key B from the manager. Use `umask 077`.
- Done when: the media server logs that it is listening, and GeekAPI tokens it issues are accepted by it (the live check in `media-server.md`).

### Phase 5: Second device
- A second machine, or the manager on a phone, can do three things with no files from this Mac: `git pull`, run the VPS update routine, and log in to Railway with the owner's account.
- Done when: a second machine has run the update routine once.

### Phase 6: Origin
- Push the unpushed commits once they are reviewed. Until then the VPS cannot receive `1be3dfc` or the commits after it.
- Done when: `git rev-list --count origin/main..main` is 0. The owner decides when.

## Known risks
1. Railway holds the sealed values. If the Railway login and the manager are both lost, the keys are regenerated: Phase 2 and Phase 3 again.
2. The manager is a single point too. The owner sets up its recovery path.
3. Until Phase 2, the signing key in Railway is one this repo cannot check. Phase 0 decides whether to regenerate it.

## Open questions
1. Which password manager?
2. Regenerate the signing key (recommended), or recover the old one if someone has it?
3. Is a public key file in the repo acceptable? (Recommended: yes.)
4. Who runs the VPS update routine: this Mac only, or a second device too? (Phase 5.)
