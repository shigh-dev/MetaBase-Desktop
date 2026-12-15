// src/main/modules/connect/connect.discovery.ts
import { isIP } from 'node:net'
import { CONNECT_PORT, type ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import { parseRelayAddress } from '../../../shared/contracts/connect/connect.network'
// Stored routes are hints only. The dialer separately enforces the configured Hub pin.
export function normalizeEndpoint(endpoint: ConnectEndpoint): ConnectEndpoint {
  if (!isConnectPeerId(endpoint.peerId) || endpoint.addresses.length > 16) throw new Error('CONNECT_ENDPOINT_INVALID')
  const addresses = new Set<string>()
  for (const address of endpoint.addresses) {
    if(parseRelayAddress(address,endpoint.peerId)){addresses.add(address);continue}
    const p = address.split('/')
    if (p.length !== 7 || p[0] !== '' || (p[1] !== 'ip4' && p[1] !== 'ip6') || p[3] !== 'tcp' || p[4] !== String(CONNECT_PORT) || p[5] !== 'p2p' || p[6] !== endpoint.peerId || isIP(p[2]) !== (p[1] === 'ip4' ? 4 : 6)) throw new Error('CONNECT_ENDPOINT_INVALID')
    if (p[1] === 'ip4' && (/^(0\.|127\.|169\.254\.|22[4-9]\.|23\d\.|24\d\.|25\d\.)/.test(p[2]))) throw new Error('CONNECT_ENDPOINT_INVALID')
    if (p[1] === 'ip6' && (/^(::|fe[89ab]|ff)/i.test(p[2]))) throw new Error('CONNECT_ENDPOINT_INVALID')
    addresses.add(address)
  }
  return { peerId: endpoint.peerId, addresses: [...addresses] }
}
export function advertisedEndpoint(peerId: string, addresses: readonly string[]): ConnectEndpoint {
  const accepted: string[] = []
  for (const address of addresses) {
    const candidate = address.endsWith(`/p2p/${peerId}`) ? address : `${address}/p2p/${peerId}`
    try { normalizeEndpoint({peerId,addresses:[candidate]}); if (accepted.length < 16) accepted.push(candidate) } catch { /* omit non-dialable address */ }
  }
  return normalizeEndpoint({peerId,addresses:accepted})
}
