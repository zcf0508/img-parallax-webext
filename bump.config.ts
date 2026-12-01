import { defineConfig } from 'bumpp'

export default defineConfig({
  commit: 'chore: release {tag}',
  tag: 'v{version}',
  push: true,
  noGitCheck: false,
  files: ['package.json'],
  execute: 'pnpm run compile && pnpm run test:run',
})
