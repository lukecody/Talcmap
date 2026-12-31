import { gzipSync, strToU8 } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
import { cities } from '../src/features/maps/cities.js';

afterEach(() => vi.unstubAllGlobals());

it('ranks exact matches before prefixes and later words without duplicating aliases', async () => {
  const data = gzipSync(
    strToU8(
      [
        'New York City\t\tUS\t-74\t41',
        'Yorktown\t\tUS\t-76\t37',
        'York\t\tGB\t-1\t54',
        'München\tMunich\tDE\t12\t48',
        'Bora Bora\t\tPF\t-151\t-16',
      ].join('\n'),
    ),
  );
  const load = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(data.slice().buffer));
  vi.stubGlobal('fetch', load);
  expect(await cities('Y')).toEqual([]);
  expect(load).not.toHaveBeenCalled();
  await expect(cities('York')).rejects.toThrow('Place index unavailable');
  const names = async (q: string) => (await cities(q)).map((p) => p.name);
  expect(await names('york')).toEqual(['York', 'Yorktown', 'New York City']);
  expect(await names('York, US')).toEqual(['Yorktown', 'New York City']);
  expect(await names('York, United Kingdom')).toEqual(['York']);
  expect(await names('munich')).toEqual(['München']);
  expect(await names('mün')).toEqual(['München']);
  expect(await names('bora')).toEqual(['Bora Bora']);
  expect(await names('zz')).toEqual([]);
  expect(load).toHaveBeenCalledTimes(2);
});
