# words: faster-whisper `small` in int8, baked into the image so the container needs no network and nothing is fetched at start.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN pip install --no-cache-dir faster-whisper==1.2.1
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8', download_root='/models')" \
 && chmod -R a+rX /models

COPY server.py /app/server.py

# uid 1000 owns /srv/geek-social-media (mounted read-only here), as it does in the media server.
USER 1000
EXPOSE 8091

HEALTHCHECK --interval=5s --timeout=3s --start-period=120s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8091/health', timeout=2)"

CMD ["python", "/app/server.py"]
