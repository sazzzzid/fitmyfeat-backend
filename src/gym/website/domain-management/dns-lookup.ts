import { Injectable } from '@nestjs/common';
import { Resolver } from 'node:dns/promises';

@Injectable()
export class DnsLookup {
  async resolveTxt(hostname: string): Promise<string[]> {
    const resolver = new Resolver();
    const records = await Promise.race([
      resolver.resolveTxt(hostname),
      new Promise<string[][]>((_, reject) => {
        setTimeout(() => reject(new Error('timeout')), 2000);
      }),
    ]);
    return records.map((parts) => parts.join(''));
  }
}
