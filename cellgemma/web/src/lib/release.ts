export function releaseLink(url: string, sha256: string, notarized: boolean) {
  if (!url && !sha256 && !notarized) return { url: '', sha256: '' };
  if (!notarized || !/^[a-f0-9]{64}$/i.test(sha256)) throw new Error('Public downloads require a verified notarized build and its SHA-256.');
  const link = new URL(url, 'https://preview.invalid');
  const relative = url.startsWith('/downloads/') && link.origin === 'https://preview.invalid' && link.pathname.startsWith('/downloads/');
  if (!(relative || url.startsWith('https://')) || link.username || link.password || link.hash || link.search ||
      !link.pathname.endsWith('.dmg') || /preview/i.test(link.pathname)) {
    throw new Error('Use a public HTTPS or /downloads/ disk image link without credentials, queries or preview labels.');
  }
  return { url, sha256 };
}

// Withhold a download link until the release workflow explicitly supplies all three values.
export const macRelease = releaseLink(process.env.PUBLIC_MAC_DOWNLOAD_URL || '', process.env.PUBLIC_MAC_SHA256 || '',
  process.env.PUBLIC_MAC_NOTARIZED === 'true');
