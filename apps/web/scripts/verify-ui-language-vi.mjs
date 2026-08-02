import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sourceRoot = join(root, 'src');
const buildDirectoryName = '.next-language-vi';
const buildRoot = join(root, buildDirectoryName);
const nextEnvPath = join(root, 'next-env.d.ts');
const originalNextEnv = existsSync(nextEnvPath) ? readFileSync(nextEnvPath, 'utf8') : null;
const allowlist = JSON.parse(
  readFileSync(join(import.meta.dirname, 'ui-language-vi-allowlist.json'), 'utf8'),
);

const forbiddenPhrases = [
  'Analysis progress',
  'Archive flight plan',
  'Battery remaining percentage',
  'Check the following before continuing',
  'Choose a valid',
  'Confirm archive',
  'Confirm publish',
  'Continue with the coordinate editor',
  'Create flight plan',
  'Drone flight planning',
  'Filter by status',
  'Loading dashboard',
  'Loading details',
  'Loading page',
  'Loading results',
  'occurrences',
  'Publish ${',
  'Timeline lộ trình',
  'The map component could not load',
  'Too many attempts',
  'Too many requests were sent',
  'Unable to reach SkyRoute',
  'Unexpected server error',
  'View flight plans',
  'Weather sample',
  'wind from this direction',
];

const sourceOnlyForbiddenPhrases = [
  'active batter',
  'Có snapshot dự đoán',
  'có thể truy vết',
  'Dữ liệu cache đã cũ',
  'Điểm cuối API chưa được cấu hình',
  'Kết quả READY',
  'Không thể xếp hàng',
  'MVP này',
  'READY không bao giờ',
  'Route segment',
  'Snapshot đã làm sạch',
  'Tệp an toàn',
  'Trạng thái nhà cung cấp',
  'Vui lòng',
  '} vertices',
];

const requiredVietnameseSmokeText = [
  { area: 'landing', text: 'Lập kế hoạch bay drone' },
  { area: 'login', text: 'Đăng nhập' },
  { area: 'register', text: 'Tạo tài khoản' },
  { area: 'dashboard', text: 'Tổng quan' },
  { area: 'flight plans', text: 'Kế hoạch bay' },
  { area: 'flight logs', text: 'Nhật ký chuyến bay' },
  { area: 'admin', text: 'Quản trị' },
  { area: '403', text: 'Không có quyền truy cập' },
  { area: '404', text: 'Không tìm thấy trang' },
  { area: 'map fallback', text: 'Không thể tải thành phần bản đồ' },
];

function files(directory, extensions) {
  const result = [];
  if (!existsSync(directory)) return result;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...files(path, extensions));
    else if (extensions.some((extension) => entry.name.endsWith(extension))) result.push(path);
  }
  return result;
}

function isAllowlisted(phrase, file) {
  const normalizedFile = relative(root, file).replaceAll('\\', '/');
  const normalizedPhrase = phrase.toLocaleLowerCase('en-US');
  return allowlist.some(
    (entry) =>
      entry.text.toLocaleLowerCase('en-US') === normalizedPhrase &&
      (entry.scope === undefined || normalizedFile.startsWith(entry.scope)),
  );
}

function scanForbidden(targetFiles, label) {
  const violations = [];
  const phrases =
    label === 'source' ? [...forbiddenPhrases, ...sourceOnlyForbiddenPhrases] : forbiddenPhrases;
  for (const file of targetFiles) {
    const content = readFileSync(file, 'utf8');
    for (const phrase of phrases) {
      if (
        content.toLocaleLowerCase('en-US').includes(phrase.toLocaleLowerCase('en-US')) &&
        !isAllowlisted(phrase, file)
      ) {
        violations.push(`${label}: ${relative(root, file)} chứa "${phrase}"`);
      }
    }
    if (/<html[^>]+lang=["']en["']/i.test(content)) {
      violations.push(`${label}: ${relative(root, file)} vẫn khai báo lang="en"`);
    }
  }
  return violations;
}

function runBuild() {
  const windows = process.platform === 'win32';
  const result = spawnSync('pnpm', ['exec', 'next', 'build'], {
    cwd: root,
    env: { ...process.env, SKYROUTE_NEXT_DIST_DIR: buildDirectoryName },
    shell: windows,
    stdio: 'inherit',
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0)
    throw new Error(`Production build failed with exit code ${result.status}.`);
}

function assertSmoke(buildFiles) {
  const output = buildFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
  const missing = requiredVietnameseSmokeText.filter(({ text }) => !output.includes(text));
  if (missing.length > 0) {
    throw new Error(
      `Production language smoke check is missing: ${missing
        .map(({ area, text }) => `${area} ("${text}")`)
        .join(', ')}`,
    );
  }
}

function validateAllowlist() {
  const invalid = allowlist.filter(
    (entry) =>
      typeof entry?.text !== 'string' ||
      entry.text.trim().length === 0 ||
      typeof entry?.reason !== 'string' ||
      entry.reason.trim().length < 8 ||
      (entry.scope !== undefined &&
        (typeof entry.scope !== 'string' ||
          entry.scope.trim().length === 0 ||
          entry.scope.includes('*'))),
  );
  if (invalid.length > 0) throw new Error('The UI language allowlist contains invalid entries.');
  const keys = allowlist.map((entry) => `${entry.text}\u0000${entry.scope ?? ''}`);
  if (new Set(keys).size !== keys.length) {
    throw new Error('The UI language allowlist contains duplicate entries.');
  }
}

try {
  validateAllowlist();
  const sourceFiles = files(sourceRoot, ['.ts', '.tsx']);
  const sourceViolations = scanForbidden(sourceFiles, 'source');
  if (sourceViolations.length > 0) throw new Error(sourceViolations.join('\n'));

  rmSync(buildRoot, { force: true, recursive: true });
  runBuild();
  const buildFiles = files(buildRoot, ['.html', '.js', '.json', '.txt']);
  const productionViolations = scanForbidden(buildFiles, 'production');
  if (productionViolations.length > 0) throw new Error(productionViolations.join('\n'));
  assertSmoke(buildFiles);
  console.log(
    `UI language verification passed (${sourceFiles.length} source files, ${sourceViolations.length} source violations, ${productionViolations.length} production violations, ${requiredVietnameseSmokeText.length} smoke checks, ${allowlist.length} documented exceptions).`,
  );
} finally {
  rmSync(buildRoot, { force: true, recursive: true });
  if (originalNextEnv === null) rmSync(nextEnvPath, { force: true });
  else writeFileSync(nextEnvPath, originalNextEnv, 'utf8');
}
