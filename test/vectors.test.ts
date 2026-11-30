import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import * as lib from '../src/index.ts';

interface VectorCase {
  name: string;
  args: unknown;
  expected?: unknown;
  throws?: boolean;
}

interface VectorFile {
  function: string;
  cases: VectorCase[];
}

const dir = new URL('../vectors/', import.meta.url);
const functions = lib as unknown as Record<string, (args: unknown) => unknown>;

const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
assert.ok(files.length > 0, 'no vector files found');

for (const file of files) {
  const vectors = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as VectorFile;
  const fn = functions[vectors.function];

  describe(vectors.function, () => {
    it('is exported by the library', () => {
      assert.equal(typeof fn, 'function');
    });

    for (const testCase of vectors.cases) {
      it(testCase.name, () => {
        assert.ok(fn, `${vectors.function} is not exported`);
        if (testCase.throws) {
          assert.throws(() => fn(testCase.args), lib.CfdCalcError);
        } else {
          assert.deepEqual(fn(testCase.args), testCase.expected);
        }
      });
    }
  });
}

describe('every exported function has vectors', () => {
  const covered = new Set(
    files.map((file) => (JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as VectorFile).function),
  );
  for (const [name, value] of Object.entries(lib)) {
    if (typeof value !== 'function' || name === 'CfdCalcError') continue;
    it(name, () => assert.ok(covered.has(name), `no vector file for ${name}`));
  }
});

describe('round trips', () => {
  const instrument = { pipSize: '0.01', tickSize: '0.001', contractSize: '100000' };

  it('pips -> price -> pips', () => {
    for (const side of ['buy', 'sell'] as const) {
      for (const kind of ['stopLoss', 'takeProfit'] as const) {
        const price = lib.protectionPriceFromPips({ entryPrice: '150.25', pips: '35.5', side, kind, instrument });
        const pips = lib.protectionPipsFromPrice({ entryPrice: '150.25', price, side, kind, instrument });
        assert.equal(pips, '35.5');
      }
    }
  });

  it('price -> profit -> price', () => {
    for (const side of ['buy', 'sell'] as const) {
      const args = { openPrice: '150.25', side, lots: '0.37', instrument, conversionRate: '0.0067' };
      const profit = lib.profitAtPrice({ ...args, closePrice: '149.895' });
      assert.equal(lib.priceForProfit({ ...args, profit }), '149.895');
    }
  });
});
