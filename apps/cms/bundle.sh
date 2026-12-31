set -eu
mkdir -p out
node ui-build.mjs
./node_modules/.bin/esbuild admin.mjs --loader:.html=text --bundle --platform=node --format=esm --minify --alias:tty=./tty.mjs --alias:node:tty=./tty.mjs --alias:child_process=./unsupported.cjs --alias:undici=./no-http.mjs --alias:worker_threads=./unsupported.cjs --alias:prompts=./unsupported.cjs --alias:node:worker_threads=./unsupported.cjs --alias:ws=./unsupported.cjs --alias:pino=./log.mjs --alias:pino-pretty=./log.mjs --banner:js='import {createRequire as makeRequire} from "node:module"; const require=makeRequire("/worker.js");' --define:import.meta.url='"file:///worker.js"' --define:process.env.NODE_ENV='"production"' --external:drizzle-kit --external:sharp --outfile=out/worker.mjs
