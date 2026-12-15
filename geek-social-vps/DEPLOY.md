# Deploying the media server

Run on the Mac unless a step says VPS. Secret values go straight into Railway or the VPS `.env`; never into git or chat.

## 0. Mongo first (Step 4a)

```
ssh root@2.24.101.90 'bash -s' < checks/4a-readonly.sh
```

It changes nothing. The change that closes 27017 is written from its output and approved before it runs. Take a VPS snapshot first.

## 1. Keys (Mac)

The upload-token key pair. GeekAPI keeps the private half; the VPS gets the public half.

```
openssl ecparam -name prime256v1 -genkey -noout -out media-signing.pem
openssl pkcs8 -topk8 -nocrypt -in media-signing.pem -outform DER | base64 | tr -d '\n' | pbcopy   # → GEEK_API_MEDIA_SIGNING_KEY
openssl ec -in media-signing.pem -pubout -outform DER 2>/dev/null | base64 | tr -d '\n'           # → GEEK_API_MEDIA_PUBLIC_KEY
rm -P media-signing.pem
```

Two API keys, one per direction (`openssl rand -base64 48 | tr -d '\n'` for each):
- **key A**, GeekAPI → media server;
- **key B**, media server → GeekAPI.

## 2. Railway, GeekAPI (one deploy, all at once)

GeekAPI refuses to start with these half set, so stage all of them, then deploy.

| Variable | Value |
|---|---|
| `GEEK_SOCIAL_MEDIA_URL` | `https://geek-media.geekatyourspot.com` |
| `GEEK_SOCIAL_MEDIA_API_KEY` | key A (sealed) |
| `GEEK_API_MEDIA_SIGNING_KEY` | the private key from step 1 (sealed) |
| `GEEK_API_CALLERS` | add `geek-social-media` to the list |
| `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` | key B (sealed) |

## 3. VPS

The media folder, and the work-mode lock's folder, which the RAG indexer shares (group 10001, "workmode"). `/run` is emptied at boot,
so systemd makes the lock folder again each time.

```
mkdir -p /srv/geek-social-media && chown 1000:1000 /srv/geek-social-media && chmod 700 /srv/geek-social-media
groupadd -g 10001 workmode
printf 'd /run/vps-workmode 2770 root 10001 -\nf /run/vps-workmode/mode.lock 0660 root 10001 -\n' > /etc/tmpfiles.d/vps-workmode.conf
systemd-tmpfiles --create /etc/tmpfiles.d/vps-workmode.conf
git clone https://github.com/jmartinemployment/geek-social-v2 /opt/geek-social-v2
cd /opt/geek-social-v2/geek-social-vps
umask 077 && nano .env
```

`.env`:

```
GEEK_API_MEDIA_PUBLIC_KEY=<public key from step 1>
GEEK_SOCIAL_MEDIA_API_KEY=<key A>
GEEK_API_URL=https://api.geekatyourspot.com
GEEK_API_KEY=<key B>
SITE_ORIGIN=https://geek-social.geekatyourspot.com
```

`SITE_ORIGIN` is not a secret: it is the one site whose pages may send files here and fetch them back from Chrome (CORS on
`/upload` and `/m/` for that origin only). Unset, no browser page may.

```
docker compose up -d --build
docker compose --profile on-demand create --build words    # built and created, not started: the media server starts it
docker compose logs media                                    # "The media server is listening."
```

Later updates: `git pull && docker compose up -d --build`, and the `create --build words` line again when `words/` changed.

Memory: words is capped at 4 GB and runs only while the media server holds the work-mode lock, so never beside an index job (the
RAG api's 7 GB cap is for indexing; it idles near 1 GB).

The RAG indexer takes the same lock once Geek-Crawler-Rag's `workmode` change is deployed. Until then the media server holds the lock
alone and nothing stops the two overlapping: deploy that first, in this order, when no index is running.

1. The lock folder above exists (`ls -ld /run/vps-workmode` shows `drwxrws--- root 10001`).
2. On the VPS, `/docker/geek-crawler-rag/docker-compose.yml` (the file the deploy runs, not the repo's `deploy/hostinger-compose.yml`)
   gets the same three changes as the repo's file: `WORKMODE_DIR: /var/run/vps-workmode` in the api's environment, the bind mount of
   `/var/run/vps-workmode` with `create_host_path: false`, and `group_add: ["10001"]`.
3. Then the push to Geek-Crawler-Rag's `main`, which deploys at once. An image without the folder refuses to start, and the query API
   goes down with it, so steps 1 and 2 come first.

## 4. Caddy (Step 4e)

First compare `Geek-Crawler-Rag/deploy/Caddyfile` (git) with the live `/docker/rag-caddy/Caddyfile`, and bring git up to the live file if
they differ. Then add:

```
geek-media.geekatyourspot.com {
	request_body {
		max_size 10GB
	}
	reverse_proxy geek-social-media:8090 {
		flush_interval -1
	}
}
```

and reload Caddy gracefully, never by restarting its container: the Caddyfile is a single-file bind mount, so edit it in place (the
same file, not a new one moved over it), then `docker exec rag-caddy-caddy-1 caddy validate --config /etc/caddy/Caddyfile` and
`docker exec rag-caddy-caddy-1 caddy reload --config /etc/caddy/Caddyfile`. Then at Namecheap: an A record, `geek-media` →
`2.24.101.90`. Caddy gets the certificate by itself once the name points at the VPS.

## 5. Check

```
curl -s https://geek-media.geekatyourspot.com/health                    # {"ok":true}
```

Then on Geek-Social-v2, `/uploads` lists the workspace's files (none yet) instead of "not set up".

## As deployed (8 Dec 2026)

Jeff chose the VPS over Railway for the media server. What was done, and what is left:

| Part | State |
|---|---|
| Step 0, Mongo | Skipped. It needs its own approval. Mongo listens on 10.8.0.1 and 172.16.0.1 only, as found |
| Step 1, keys | Made on the Mac on 8 Dec and set by stdin, never shown: GeekAPI holds the private key, key A and key B; the VPS `.env` holds the public key, key A and key B, copied from the Railway service below and checked by hash |
| Step 2, GeekAPI | `GEEK_SOCIAL_MEDIA_URL` is `https://geek-media.geekatyourspot.com`; `geek-social-media` is in `GEEK_API_CALLERS`. Until the A record exists GeekAPI logs `media_unavailable` at its start and the media routes answer that the server cannot be reached; nothing else is affected |
| Step 3, VPS | `/srv/geek-social-media` (1000:1000, 700) and the clone at `/opt/geek-social-v2` made; `.env` mode 600. The work-mode folder, `/etc/tmpfiles.d/vps-workmode.conf` and group 10001 were already there (6 Dec). `docker compose up -d --build` started `geek-social-media-1` (image `geek-social-media:local`, port 8090 on the Docker networks only, on `geek-crawler-rag_default` as `geek-social-media`) and `geek-social-docker-socket-proxy-1`; `geek-social-words` is built and created, not started |
| Step 3, RAG side | Not done: the three changes to `/docker/geek-crawler-rag/docker-compose.yml` and the Geek-Crawler-Rag deploy. Until then the media server holds the work-mode lock alone |
| Step 4, Caddy | The `geek-media.geekatyourspot.com` block is in the live `/docker/rag-caddy/Caddyfile` (backup `Caddyfile.bak-20261208`), validated and reloaded. Over http the name answers 308 to https; https waits for the certificate, which waits for DNS |
| Step 4, git | `Geek-Crawler-Rag/deploy/Caddyfile` differs from the live file: git has a comment line the live file lacks, and lacks the `geek-media` block. Not pushed, because every push to Geek-Crawler-Rag's `main` builds and deploys a new image, which restarts the RAG api |
| DNS | Wanted: A, `geek-media`, `2.24.101.90`. No CNAME or TXT record for Railway is needed |
| Railway | The `geek-social-media` service made on 8 Dec is off: its deployment removed, its GitHub source disconnected and its custom domain deleted. On 15 Dec the service and its 50 GB volume were deleted: its HTTP log showed no uploads, only GeekAPI's readiness checks |
| Old words container | `geek-social-vps-words-1` (`/docker/geek-social-vps`, OpenCut-AI, port 8421) still runs; retire it after `words` has transcribed one real video (plans/open-work.md) |
