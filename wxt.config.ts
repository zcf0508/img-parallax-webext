import { defineConfig } from 'wxt'

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'Img Parallax',
    description: 'Add an on-image parallax toggle to any web page, powered by img-auto-parallax.',
    minimum_chrome_version: '113',
    permissions: ['storage'],
    host_permissions: ['<all_urls>'],
    action: {
      default_title: 'Img Parallax 设置',
    },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    web_accessible_resources: [
      {
        resources: [
          'parallax.html',
          'assets/*',
          'chunks/*',
          'vendor/img-auto-parallax/*',
        ],
        matches: ['<all_urls>'],
      },
    ],
  },
})
