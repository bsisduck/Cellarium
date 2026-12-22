export const macRelease = {
  url: process.env.PUBLIC_MAC_DOWNLOAD_URL || '',
  sha256: process.env.PUBLIC_MAC_SHA256 || '',
  notarized: process.env.PUBLIC_MAC_NOTARIZED === 'true',
};
