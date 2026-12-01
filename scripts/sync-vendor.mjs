import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(projectRoot, 'node_modules', 'img-auto-parallax-cdn')
const destination = join(projectRoot, 'public', 'vendor', 'img-auto-parallax')

async function main() {
  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
  const version = typeof packageJson.version === 'string' ? packageJson.version : 'unknown'

  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })

  await cp(join(packageRoot, 'dist'), join(destination, 'dist'), { recursive: true })
  await cp(join(packageRoot, 'models'), join(destination, 'models'), { recursive: true })
  await cp(join(packageRoot, 'LICENSE.md'), join(destination, 'LICENSE.md'))
  await cp(join(packageRoot, 'README.md'), join(destination, 'README.md'))

  await writeFile(
    join(destination, 'vendor.json'),
    `${JSON.stringify({
      package: 'img-auto-parallax-cdn',
      version,
      license: 'MIT',
      bundledModels: {
        fastdepth: 'MIT',
        'depth-anything': 'Apache-2.0',
      },
      notice: 'See models/NOTICE.md and the license files in this directory.',
    }, null, 2)}\n`,
    'utf8',
  )

  console.log(`Synced img-auto-parallax-cdn ${version} into public/vendor/img-auto-parallax`)
}

await main()
