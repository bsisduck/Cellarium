/** Only an explicitly trusted HTTPS origin may extend local pairing. */
export function companionArgs(args: string[]): string[] {
  if (!args.length) return [];
  if (args.length === 2 && args[0] === '--origin' && /^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/?$/.test(args[1])) {
    const url = URL.parse(args[1]);
    if (url && url.hostname.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part))) {
      return ['--origin', url.origin];
    }
  }
  throw new Error('Use bun run local or specify one trusted HTTPS origin with --origin https://study.example.org');
}
