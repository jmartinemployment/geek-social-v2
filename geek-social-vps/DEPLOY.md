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
| `GEEK_SOCIAL_MEDIA_URL` | `https://media.geekatyourspot.com` |
| `GEEK_SOCIAL_MEDIA_API_KEY` | key A (sealed) |
| `GEEK_API_MEDIA_SIGNING_KEY` | the private key from step 1 (sealed) |
| `GEEK_API_CALLERS` | add `geek-social-media` to the list |
| `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` | key B (sealed) |

## 3. VPS

```
mkdir -p /srv/geek-social-media && chown 1000:1000 /srv/geek-social-media && chmod 700 /srv/geek-social-media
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
```

```
docker compose up -d --build
docker compose logs media    # "The media server is listening."
```

Later updates: `git pull && docker compose up -d --build`.

## 4. Caddy (Step 4e)

First compare `Geek-Crawler-Rag/deploy/Caddyfile` (git) with the live `/docker/rag-caddy/Caddyfile`, and bring git up to the live file if
they differ. Then add:

```
media.geekatyourspot.com {
	request_body {
		max_size 10GB
	}
	reverse_proxy geek-social-media:8090 {
		flush_interval -1
	}
}
```

and reload Caddy. Then at Namecheap: an A record, `media` → `2.24.101.90`.

## 5. Check

```
curl -s https://media.geekatyourspot.com/health                    # {"ok":true}
```

Then on Geek-Social-v2, `/uploads` lists the workspace's files (none yet) instead of "not set up".
