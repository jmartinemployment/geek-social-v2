# Media keys: take them off this Mac

## Context
- The media server's keys were made on this Mac and moved to Railway by the clipboard. The clipboard no longer holds the signing key: on 6 Dec afternoon it held 30 characters, and the key is 184.
- Railway seals the signing key, and nobody can read it back. Keys A and B are sealed in Railway too. They are readable only in the VPS `.env`, once it is written, to root over SSH.
- The public half of the signing pair is one file on this Mac: `~/media-keys/public-key.txt`. It is single-line base64 SPKI DER, 124 characters. That is the format `publicKeyFromBase64` in `geek-social-vps/media/token.js` requires. It is not PEM.
- Checked 6 Dec with nothing written: a P-256 key generates in memory, with a 184-character private half and a 124-character public half.
- The Railway CLI is linked from this Mac. Linking Geek-Social-v2 to the GeekAPI project would make `railway up` in that folder deploy to GeekAPI.
- 12 commits on `main` are not on `origin`. The VPS update routine pulls from `origin`, and pushing `main` also deploys Vercel.
- Runtime does not depend on this Mac. GeekAPI runs on Railway. The media server will run on the VPS from its own `.env`.
- GeekAPI is up: `/health` returned 200 on 6 Dec, and deployment `19f22a34` has run since 15:29 UTC.

## Goal
No secret exists only on this Mac. Losing this Mac costs the unpushed commits and nothing else, once Phase 5 is done. The signing key, key A and key B live in GitHub Actions secrets and in Railway. Keys A and B also live in the VPS `.env`. Those stores are write-only, so if both GitHub and Railway lose the signing key, recovery is regeneration: Phase 1 and Phase 2 again. Every step names where its secrets come from and where they go. No password manager, no paid service.

## Non-goals
- Changing what runs where. The architecture stays.
- The RAG secrets (handoff item 5). That is a separate rotation.
- Pushing commits, and the Vercel deploy a push triggers. Those are the owner's call.

## Decisions (decided by the owner on 6 Dec; the owner may change them in Phase 0)
1. **Durable store: GitHub Actions secrets**, set with `gh secret set` on `jmartinemployment/geek-social-v2`. They hold the signing key, key A and key B. They are write-only: `gh` can list their names but cannot read a value. They are for write and recovery by regeneration, not for reading back. Names and what each feeds:

   | GitHub secret | Railway (GeekAPI) | VPS `.env` |
   |---|---|---|
   | `MEDIA_SIGNING_KEY` | `GEEK_API_MEDIA_SIGNING_KEY` | (none; the VPS holds only the public key) |
   | `MEDIA_KEY_A` | `GEEK_SOCIAL_MEDIA_API_KEY` | `GEEK_SOCIAL_MEDIA_API_KEY` |
   | `MEDIA_KEY_B` | `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` | `GEEK_API_KEY` |

   Any workflow in the repo can read these secrets. Before a workflow uses them, put them in a protected environment.
2. **Public key in the repo:** `geek-social-vps/media-signing-public-key.txt`, single-line base64 SPKI DER, 124 characters. It is not secret. Until Phase 5, the VPS gets it from the Mac's repo file over SSH, as a file, not as a command-line argument. After Phase 5 it arrives with `git pull`.
3. **No files, no clipboard, no `rm -P`.** Keys are generated in memory in one shell session, and the values come from commands, not typed text, so shell history records no value. Each value goes by stdin only. `rm -P` is not used: it does not reliably erase on APFS or SSDs.
4. **No linked folder.** Commands pass the IDs with `-p`, `-s` and `-e`: project `de6ac613-03cf-401d-b01a-cadc6042deb5`, service `a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3`, environment `b264a128-d2ad-4989-970d-e85294f9b4dc`.
5. **Signing key: regenerate.** The old private value cannot be read back, and nothing stored depends on it, because the media server has not started on the VPS.
6. **Keys A and B: rotate together**, in the same session as the signing key, so all three are written in one change window.

## Phases

### Phase 0: Confirm (owner)
- Confirm that no copy of the old signing key, key A or key B exists elsewhere. The chat cannot check this.
- Confirm `gh auth status` is logged in with rights to set secrets on `jmartinemployment/geek-social-v2`.
- Confirm `railway whoami` works.
- Confirm `ssh root@2.24.101.90` works. The handoff says the auto-mode classifier has blocked VPS writes before. If it blocks one here, stop and report it.
- Done when: all four are confirmed.

### Phase 1: Generate, distribute, clean up (this Mac, once)
Run in one shell session, from the repo root. The VPS staging file is written in this session, because the values exist only here.

1. Generate everything in memory:
   ```
   priv=$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -outform DER | base64 | tr -d '\n')
   pub=$(printf %s "$priv" | base64 -d | openssl pkey -inform DER -pubout -outform DER | base64 | tr -d '\n')
   key_a=$(openssl rand -base64 48 | tr -d '\n')
   key_b=$(openssl rand -base64 48 | tr -d '\n')
   ```
2. Write the public half to the repo file:
   ```
   printf %s "$pub" > geek-social-vps/media-signing-public-key.txt
   ```
3. Write the GitHub Actions secrets:
   ```
   printf %s "$priv"  | gh secret set MEDIA_SIGNING_KEY -R jmartinemployment/geek-social-v2
   printf %s "$key_a" | gh secret set MEDIA_KEY_A -R jmartinemployment/geek-social-v2
   printf %s "$key_b" | gh secret set MEDIA_KEY_B -R jmartinemployment/geek-social-v2
   ```
4. Stage the Railway variables, with no deploy:
   ```
   printf %s "$priv"  | railway variable set GEEK_API_MEDIA_SIGNING_KEY --stdin --skip-deploys -p de6ac613-03cf-401d-b01a-cadc6042deb5 -s a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3 -e b264a128-d2ad-4989-970d-e85294f9b4dc
   printf %s "$key_a" | railway variable set GEEK_SOCIAL_MEDIA_API_KEY --stdin --skip-deploys -p de6ac613-03cf-401d-b01a-cadc6042deb5 -s a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3 -e b264a128-d2ad-4989-970d-e85294f9b4dc
   printf %s "$key_b" | railway variable set GEEK_API_KEY_GEEK_SOCIAL_MEDIA --stdin --skip-deploys -p de6ac613-03cf-401d-b01a-cadc6042deb5 -s a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3 -e b264a128-d2ad-4989-970d-e85294f9b4dc
   railway variable set GEEK_SOCIAL_MEDIA_URL=https://geek-media.geekatyourspot.com --skip-deploys -p de6ac613-03cf-401d-b01a-cadc6042deb5 -s a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3 -e b264a128-d2ad-4989-970d-e85294f9b4dc
   ```
   The URL is not a secret, so it may be typed.
5. Stage the VPS `.env` in a root-only file, to be moved into place in Phase 3. The values stay in this session and go over SSH on stdin:
   ```
   { printf 'GEEK_API_MEDIA_PUBLIC_KEY=%s\nGEEK_SOCIAL_MEDIA_API_KEY=%s\nGEEK_API_URL=https://api.geekatyourspot.com\nGEEK_API_KEY=%s\n' "$pub" "$key_a" "$key_b"; } | ssh root@2.24.101.90 'umask 077 && cat > /root/geek-social-media.env'
   ```
6. Clear memory and delete the old folder:
   ```
   unset priv pub key_a key_b
   rm -rf ~/media-keys
   ```
7. Update `geek-social-vps/DEPLOY.md`: rewrite steps 1 to 3 to this pattern, with the table in Decision 1. Remove the clipboard, `~/media-keys` and `railway link`.
- Done when: `gh secret list -R jmartinemployment/geek-social-v2` shows the three names, Railway has the four staged variables, the repo file holds the public key, the VPS has `/root/geek-social-media.env` with mode 600, DEPLOY.md matches this plan, and `~/media-keys` is gone.

### Phase 2: Railway (one GeekAPI deploy)
1. Check `GEEK_API_CALLERS` includes `geek-social-media`. Names only.
2. Remove `GEEK_API_MEDIA_PUBLIC_KEY` from GeekAPI if it is set. The settings reader in `RepurposingMediaSettings.cs` does not read it.
3. Trigger one GeekAPI deploy, so the staged variables take effect.
- Done when: `/health` returns 200, the deployment stays up for 10 minutes, and the deploy log has no "half set up" error.

### Phase 3: VPS (DEPLOY.md step 3, after Phase 2)
The VPS has no clone yet, so the `.env` from Phase 1 waits for it.
1. Create `/srv/geek-social-media` (owner 1000:1000, mode 700), the `workmode` group and the lock folder, as DEPLOY.md step 3 says.
2. Clone the repo to `/opt/geek-social-v2`.
3. Move the staged file into place and delete the staging copy:
   ```
   install -m 600 /root/geek-social-media.env /opt/geek-social-v2/geek-social-vps/.env && rm /root/geek-social-media.env
   ```
4. From `/opt/geek-social-v2/geek-social-vps`, run `docker compose up -d --build`. Build `words` but do not start it.
- Done when: `docker compose logs media` says the media server is listening, and GeekAPI tokens it issues are accepted (the live check in `media-server.md`).

### Phase 4: Second device
- A second machine can run `git pull`, run the VPS update routine, and log in to Railway with the owner's account. It can also rotate the keys with Phase 1. It cannot read them: no device can.
- Done when: a second machine has run the update routine once.

### Phase 5: Origin
- Push the unpushed commits once they are reviewed. After that, the VPS gets the repo copy of the public key with `git pull`.
- Done when: `git rev-list --count origin/main..main` is 0. The owner decides when.

## Known risks
1. **Write-only stores.** GitHub and Railway can't be read back. If both lose the signing key, regenerate it: Phase 1 and Phase 2 again, then rewrite the VPS `.env` in Phase 3. Keys A and B have a second copy, the VPS `.env`, which root can read over SSH.
2. **Workflows read GitHub secrets.** Any workflow in the repo can read these three secrets, so the protected environment in Decision 1 comes before any workflow uses them.
3. **Socket proxy.** The handoff notes `POST: "0"` in `geek-social-vps/compose.yml` likely blocks words' start and stop, because the Tecnativa template denies non-GET requests. Test on the VPS before the first transcription.
4. **The public key reaches the VPS from this Mac until Phase 5.** Phase 3 uses the Mac's repo file over SSH.

## Open questions
None. The store is decided. The first step is Phase 0, which the owner confirms.
