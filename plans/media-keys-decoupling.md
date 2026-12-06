# Media keys: take them off this Mac

## Context
- The media server's keys were made on this Mac and moved to Railway by the clipboard. Railway seals the signing key, so no one can read it back. Keys A and B exist only in Railway and in the VPS `.env` that is not yet written.
- The public half of the signing pair is one file on this Mac: `~/media-keys/public-key.txt`. It is single-line base64 DER (SubjectPublicKeyInfo, 124 characters). That is the format `publicKeyFromBase64` in `geek-social-vps/media/token.js` requires. It is not PEM.
- The clipboard no longer holds the signing key. On 6 Dec afternoon it held 30 characters; the key is 184.
- Checked 6 Dec with no file written: a P-256 key can be generated in memory. Its private half is 184 characters of base64 PKCS#8 and its public half is 124 characters of base64 SPKI. This matches the sizes above.
- The Railway CLI is linked from this Mac. Linking Geek-Social-v2 to the GeekAPI project would make `railway up` in that folder deploy to GeekAPI.
- 12 commits on `main` are not on `origin`, and the VPS update routine pulls from `origin`. Pushing `main` also deploys Vercel.
- Runtime does not depend on this Mac. GeekAPI runs on Railway. The media server will run on the VPS from its own `.env`.

## Goal
No key or secret exists on one device only. Losing this Mac should cost a login, not a regenerated key. Every setup step names where its secrets come from and where they go.

## Non-goals
- Changing what runs where. The architecture stays.
- The RAG secrets (handoff item 5). That is a separate rotation.
- Pushing commits, and the Vercel deploy a push triggers. Those are the owner's call.

## Decisions (proposed; the owner confirms each one in Phase 0)
1. **Durable copy in a password manager.** The manager holds the private signing key, key A and key B. Each entry records where its value is set: the Railway variable name, and the VPS `.env` key.
2. **Public key in the repo.** `geek-social-vps/media-signing-public-key.txt`, single-line base64 SPKI DER, as in Context. It is not secret. The VPS gets it from the manager for `.env` (Phase 4). The repo copy reaches the VPS only when `origin` is pushed (Phase 6).
3. **No files, no clipboard, no `rm -P`.** Keys are generated in memory and never written to disk. `rm -P` is not relied on: it does not reliably erase data on APFS or SSDs. Secrets move by stdin or a pipe, never as a literal on the command line, so they stay out of shell history and the process list. `~/media-keys` is deleted at the end of Phase 1.
4. **No linked folder.** Runbook commands pass the IDs with `-p`, `-s` and `-e`, so no folder gets linked. Project `de6ac613-03cf-401d-b01a-cadc6042deb5`, service `a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3`, environment `b264a128-d2ad-4989-970d-e85294f9b4dc`.
5. **Signing key: regenerate.** The old private value cannot be read back from Railway. No token or stored file depends on the old key, because the media server has not started on the VPS. Generate a new pair. Put the new private half in the manager and in Railway, and the new public half in the repo. GeekAPI redeploys once.
6. **Keys A and B: rotate together.** Generate both new. Set them in GeekAPI and the VPS `.env` in the same change window.

## Phases

### Phase 0: Decide (owner)
- Pick the password manager. Its CLI commands are written into DEPLOY.md once it is picked.
- Confirm that no copy of the old signing key, key A or key B exists elsewhere. You check this; the chat does not.
- Confirm or change decisions 1 to 6.
- Done when: each decision is confirmed or changed in this file.

### Phase 1: Generate, store and write the repo file (this Mac, once)
1. Generate the signing key in memory, store the private half in the manager from stdin, and write the public half to the repo file. The shell is the only place the value exists:
   ```
   priv=$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -outform DER | base64 | tr -d '\n')
   printf %s "$priv" | <manager store command, reading stdin>
   printf %s "$priv" | base64 -d | openssl pkey -inform DER -pubout -outform DER | base64 | tr -d '\n' > geek-social-vps/media-signing-public-key.txt
   unset priv
   ```
2. Generate key A and key B (`openssl rand -base64 48 | tr -d '\n'` each) and store each in the manager the same way.
3. Update `geek-social-vps/DEPLOY.md` steps 1 to 3 to the same pattern. Remove the clipboard, `~/media-keys` and `railway link`.
4. Delete `~/media-keys`.
- Done when: three manager entries exist, the repo file holds the public key, DEPLOY.md matches this plan, and `~/media-keys` is gone.

### Phase 2: Railway (one GeekAPI deploy)
1. Set these from the manager with stdin, so no value appears on a command line: `GEEK_SOCIAL_MEDIA_API_KEY` (key A), `GEEK_API_MEDIA_SIGNING_KEY`, and `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` (key B). Pipe each one into `railway variable set NAME --stdin --skip-deploys`, with `-p`, `-s` and `-e` from Decision 4. Set `GEEK_SOCIAL_MEDIA_URL` to `https://geek-media.geekatyourspot.com`.
2. Check `GEEK_API_CALLERS` includes `geek-social-media`. Names only.
3. Remove `GEEK_API_MEDIA_PUBLIC_KEY` from GeekAPI if it is set. The settings reader in `RepurposingMediaSettings.cs` does not read it.
4. Deploy once.
- Done when: `/health` returns 200, and the deployment stays up for 10 minutes.

### Phase 3: VPS (DEPLOY.md step 3, after Phase 2)
- Write `.env` with `GEEK_API_MEDIA_PUBLIC_KEY` from the manager entry (not from the repo file), and key A and key B from the manager. Use `umask 077`. Phase 3 does not wait for Phase 5.
- Done when: the media server logs that it is listening, and GeekAPI tokens it issues are accepted by it (the live check in `media-server.md`).

### Phase 4: Second device
- A second machine, or the manager on a phone, can do three things with no files from this Mac: `git pull`, run the VPS update routine, and log in to Railway with the owner's account.
- Done when: a second machine has run the update routine once.

### Phase 5: Origin
- Push the unpushed commits once they are reviewed. Until then the VPS cannot pull `1be3dfc` or the repo copy of the public key. Phase 3 does not need the push.
- Done when: `git rev-list --count origin/main..main` is 0. The owner decides when.

## Known risks
1. Railway holds the sealed values. If the Railway login and the manager are both lost, the keys are regenerated: Phase 1 and Phase 2 again.
2. The manager is a single point too. The owner sets up its recovery path.
3. Until Phase 1, the signing key in Railway is one this repo cannot check. Phase 0 decides whether to regenerate it.

## Open questions
1. Which password manager?
2. Regenerate the signing key (recommended), or recover the old one if someone has it?
3. Is a public key file in the repo acceptable? (Recommended: yes.)
4. Who runs the VPS update routine: this Mac only, or a second device too? (Phase 4.)
