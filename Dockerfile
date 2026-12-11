FROM node:20-bookworm
ENV DEBIAN_FRONTEND=noninteractive PYTHON=python3 WHISPER_MODEL=tiny WHISPER_DEVICE=cpu WHISPER_COMPUTE_TYPE=int8 DISABLE_DEMUCS=1
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip python3-dev build-essential ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package.json ./package.json
COPY site/ ./site
RUN npm install --omit=dev
COPY backend/ ./
RUN python3 -m pip install --no-cache-dir --break-system-packages -r requirements-cloud.txt
RUN mkdir -p uploads/takes
EXPOSE 3000
CMD ["npm","start"]
