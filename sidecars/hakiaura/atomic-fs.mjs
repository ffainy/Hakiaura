import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

const RETRYABLE_WIN_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const DEFAULT_MAX_WAIT_MS = 1500;
const SLEEP_WAIT_ARRAY = new Int32Array(new SharedArrayBuffer(4));

function isRetryableRenameError(err) {
  return process.platform === 'win32' && Boolean(err && RETRYABLE_WIN_CODES.has(err.code));
}

function nextBackoffDelayMs(attempt, remainingMs) {
  const jitter = Math.floor(Math.random() * 15);
  return Math.min(remainingMs, 10 * (attempt + 1) + jitter, 120);
}

function sleepSync(delayMs) {
  if (delayMs > 0) {
    Atomics.wait(SLEEP_WAIT_ARRAY, 0, 0, delayMs);
  }
}

function sleepAsync(delayMs) {
  if (delayMs <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function unlinkQuietSync(filePath) {
  try {
    unlinkSync(filePath);
  } catch {}
}

async function unlinkQuietAsync(filePath) {
  try {
    await unlink(filePath);
  } catch {}
}

export function atomicWriteFile(filePath, content, opts = {}) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  const maxWaitMs = opts.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const isString = typeof content === 'string';
  const writeOpts = isString
    ? { flag: 'wx', encoding: opts.encoding || 'utf8' }
    : { flag: 'wx' };

  let renamed = false;
  try {
    writeFileSync(tmpPath, content, writeOpts);
    const deadline = Date.now() + maxWaitMs;
    let attempt = 0;
    while (true) {
      try {
        renameSync(tmpPath, filePath);
        renamed = true;
        return;
      } catch (err) {
        const remaining = deadline - Date.now();
        if (!isRetryableRenameError(err) || remaining <= 0) {
          throw err;
        }
        sleepSync(nextBackoffDelayMs(attempt, remaining));
        attempt += 1;
      }
    }
  } finally {
    if (!renamed) {
      unlinkQuietSync(tmpPath);
    }
  }
}

export function atomicWriteJson(filePath, data, opts = {}) {
  return atomicWriteFile(filePath, `${JSON.stringify(data, null, 2)}\n`, opts);
}

export async function atomicRenameAsync(tempPath, targetPath, opts = {}) {
  const maxWaitMs = opts.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const cleanupOnError = opts.cleanupOnError !== false;
  const deadline = Date.now() + maxWaitMs;
  let attempt = 0;
  try {
    while (true) {
      try {
        await rename(tempPath, targetPath);
        return;
      } catch (err) {
        const remaining = deadline - Date.now();
        if (!isRetryableRenameError(err) || remaining <= 0) {
          throw err;
        }
        await sleepAsync(nextBackoffDelayMs(attempt, remaining));
        attempt += 1;
      }
    }
  } catch (err) {
    if (cleanupOnError) {
      await unlinkQuietAsync(tempPath);
    }
    throw err;
  }
}
