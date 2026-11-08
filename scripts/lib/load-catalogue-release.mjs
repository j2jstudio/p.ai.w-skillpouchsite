import fs from 'node:fs';
import path from 'node:path';

/**
 * 读取站点已发布的目录索引和对应 release。
 * 页面上的版本、变更和撤下记录只来自这份 JSON，不另写一套文案。
 */
export function loadCatalogueRelease(siteRoot) {
  const indexPath = path.join(siteRoot, 'public/catalogue/v1/index.json');
  if (!fs.existsSync(indexPath)) {
    return null;
  }
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const catalogueUrl = String(index.catalogueUrl || '');
  if (!catalogueUrl.startsWith('/catalogue/v1/releases/')) {
    return { index, document: null };
  }
  const docPath = path.join(siteRoot, 'public', catalogueUrl.replace(/^\//, ''));
  if (!fs.existsSync(docPath)) {
    return { index, document: null };
  }
  return {
    index,
    document: JSON.parse(fs.readFileSync(docPath, 'utf8')),
  };
}
