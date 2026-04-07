FROM node:24-slim

RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*
RUN npm i -g @anthropic-ai/claude-code

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Own the work directory but nothing else
RUN chown -R node:node /app

USER node

ENV GIT_AUTHOR_NAME="error-agent[bot]"
ENV GIT_AUTHOR_EMAIL="error-agent[bot]@users.noreply.github.com"
ENV GIT_COMMITTER_NAME="error-agent[bot]"
ENV GIT_COMMITTER_EMAIL="error-agent[bot]@users.noreply.github.com"

ENTRYPOINT ["npx", "tsx", "bin/fix-errors.ts"]
