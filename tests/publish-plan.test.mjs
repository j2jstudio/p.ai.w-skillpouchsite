import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNextReleaseSequence,
  planCataloguePublish,
  publishCatalogueObjects,
} from '../scripts/lib/publish-plan.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogueRoot = path.resolve(__dirname, '../public/catalogue/v1');

test('plans release objects before the catalogue index', () => {
  const plan = planCataloguePublish(catalogueRoot);
  assert.deepEqual(
    plan.objects.map((object) => object.key),
    [
      'catalogue/v1/releases/1/catalogue.json',
      'catalogue/v1/releases/1/catalogue.json.sha256',
      'catalogue/v1/releases/1/catalogue.sig',
      'catalogue/v1/index.json',
    ],
  );
  assert.equal(plan.catalogueVersion, '2026.11.0');
  assert.equal(plan.releaseSequence, 1);
});

test('rejects an index whose version does not match the release', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-publish-'));
  fs.cpSync(catalogueRoot, tmp, { recursive: true });
  const indexPath = path.join(tmp, 'index.json');
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  index.catalogueVersion = '2026.11.9';
  fs.writeFileSync(indexPath, JSON.stringify(index));
  assert.throws(() => planCataloguePublish(tmp), /catalogueVersion mismatch/);
});

test('requires a strictly newer release sequence', () => {
  assert.throws(() => assertNextReleaseSequence(1, 1), /must be greater than 1/);
  assert.throws(() => assertNextReleaseSequence(1, 0), /must be greater than 1/);
  assert.equal(assertNextReleaseSequence(1, 2), undefined);
});

test('stops after a failed object and does not publish the index', async () => {
  const plan = planCataloguePublish(catalogueRoot);
  const written = [];
  await assert.rejects(
    publishCatalogueObjects(plan, async (object) => {
      if (object.key.endsWith('.sha256')) {
        throw new Error('put failed');
      }
      written.push(object.key);
    }),
    /put failed/,
  );
  assert.deepEqual(written, ['catalogue/v1/releases/1/catalogue.json']);
});
