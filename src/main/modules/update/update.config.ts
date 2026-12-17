// src/main/modules/update/update.config.ts
export const releaseRoot =
  'https://github.com/shigh-dev/MetaBase-Releases/releases'
export const publicKey = 'MCowBQYDK2VwAyEA8FevkN9S9Iohy5D6eiAkOQFEOwjVyvZTCCPfY1ISAzo='
export const product = 'af.metabase.app'
export const stable = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
export const artifact = (version: string) =>
  'metabase-' + version + '-setup.exe'
