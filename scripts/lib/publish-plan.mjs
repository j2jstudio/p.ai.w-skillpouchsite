import fs from 'node:fs';
import path from 'node:path';
import { validateCatalogueDocument } from './catalogue-builder.mjs';
import { verifyCatalogueEnvelope } from './sign-catalogue.mjs';

const INDEX_KEY = 'catalogue/v1/index.json';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * 规划一次目录发布：先校验，再给出上传顺序。
 * 只读取已经签好的文件，不接触私钥。
 */
export function planCataloguePublish(catalogueRoot) {
  const root = path.resolve(catalogueRoot);
  const indexPath = path.join(root, 'index.json');
  if (!fs.existsSync(indexPath)) {
    throw new Error('[publish] Missing index.json');
  }
  const index = readJson(indexPath);
  const catalogueUrl = String(index.catalogueUrl || '');
  const prefix = '/catalogue/v1/';
  if (!catalogueUrl.startsWith(prefix) || !catalogueUrl.endsWith('/catalogue.json')) {
    throw new Error(`[publish] Unexpected catalogueUrl: ${catalogueUrl}`);
  }

  const releaseRel = catalogueUrl.slice(prefix.length);
  const cataloguePath = path.join(root, releaseRel);
  const releaseDir = path.dirname(cataloguePath);
  const shaPath = path.join(releaseDir, 'catalogue.json.sha256');
  const sigPath = path.join(releaseDir, 'catalogue.sig');
  for (const filePath of [cataloguePath, shaPath, sigPath]) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`[publish] Missing ${path.basename(filePath)}`);
    }
  }

  const catalogueBytes = fs.readFileSync(cataloguePath);
  const document = JSON.parse(catalogueBytes.toString('utf8'));
  validateCatalogueDocument(document);
  if (document.catalogueVersion !== index.catalogueVersion) {
    throw new Error(
      `[publish] catalogueVersion mismatch: index=${index.catalogueVersion}, doc=${document.catalogueVersion}`,
    );
  }
  if (document.releaseSequence !== index.currentReleaseSequence) {
    throw new Error(
      `[publish] releaseSequence mismatch: index=${index.currentReleaseSequence}, doc=${document.releaseSequence}`,
    );
  }

  const shaText = fs.readFileSync(shaPath, 'utf8');
  const envelope = readJson(sigPath);
  verifyCatalogueEnvelope({
    catalogueBytes,
    sha256Text: shaText,
    envelope,
  });

  const sequence = document.releaseSequence;
  const releaseKey = `catalogue/v1/releases/${sequence}`;
  return {
    catalogueVersion: document.catalogueVersion,
    releaseSequence: sequence,
    objects: [
      { key: `${releaseKey}/catalogue.json`, localPath: cataloguePath },
      { key: `${releaseKey}/catalogue.json.sha256`, localPath: shaPath },
      { key: `${releaseKey}/catalogue.sig`, localPath: sigPath },
      { key: INDEX_KEY, localPath: indexPath },
    ],
  };
}

/** 回退和新发布都使用更大的序号，不覆盖已有 release。 */
export function assertNextReleaseSequence(currentSequence, nextSequence) {
  if (!Number.isInteger(nextSequence) || nextSequence <= currentSequence) {
    throw new Error(
      `[publish] release sequence ${nextSequence} must be greater than ${currentSequence}`,
    );
  }
}

/**
 * 按清单顺序上传。中途失败时不再写后续对象，因此索引不会先于版本文件更新。
 */
export async function publishCatalogueObjects(plan, putObject) {
  const written = [];
  for (const object of plan.objects) {
    await putObject(object);
    written.push(object.key);
  }
  return written;
}
